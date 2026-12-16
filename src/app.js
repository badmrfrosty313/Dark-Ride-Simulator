(() => {
  "use strict";

  const canvas = document.getElementById("rideCanvas");
  const ctx = canvas.getContext("2d");

  const ui = {
    systemStatus: document.getElementById("systemStatus"),
    dispatchBtn: document.getElementById("dispatchBtn"),
    autoDispatchBtn: document.getElementById("autoDispatchBtn"),
    rideStopBtn: document.getElementById("rideStopBtn"),
    resetBtn: document.getElementById("resetBtn"),
    speedRange: document.getElementById("speedRange"),
    speedValue: document.getElementById("speedValue"),
    vehicleEmpty: document.getElementById("vehicleEmpty"),
    vehicleTelemetry: document.getElementById("vehicleTelemetry"),
    vehicleId: document.getElementById("vehicleId"),
    vehicleState: document.getElementById("vehicleState"),
    vehicleSpeed: document.getElementById("vehicleSpeed"),
    vehicleZone: document.getElementById("vehicleZone"),
    vehicleBlock: document.getElementById("vehicleBlock"),
    vehicleReservation: document.getElementById("vehicleReservation"),
    vehicleOnboard: document.getElementById("vehicleOnboard"),
    vehicleLap: document.getElementById("vehicleLap"),
    faultBtn: document.getElementById("faultBtn"),
    recoverBtn: document.getElementById("recoverBtn"),
    maintenanceBtn: document.getElementById("maintenanceBtn"),
    returnServiceBtn: document.getElementById("returnServiceBtn"),
    activeMetric: document.getElementById("activeMetric"),
    completedMetric: document.getElementById("completedMetric"),
    throughputMetric: document.getElementById("throughputMetric"),
    faultMetric: document.getElementById("faultMetric"),
    eventLog: document.getElementById("eventLog"),
    clearLogBtn: document.getElementById("clearLogBtn"),
    blockBoard: document.getElementById("blockBoard"),
    blockSelect: document.getElementById("blockSelect"),
    toggleBlockLockBtn: document.getElementById("toggleBlockLockBtn"),
    queueMetric: document.getElementById("queueMetric"),
    loadedMetric: document.getElementById("loadedMetric"),
    arrivalRateRange: document.getElementById("arrivalRateRange"),
    arrivalRateValue: document.getElementById("arrivalRateValue"),
    scenarioCascadeBtn: document.getElementById("scenarioCascadeBtn"),
    scenarioJamBtn: document.getElementById("scenarioJamBtn"),
    scenarioSurgeBtn: document.getElementById("scenarioSurgeBtn"),
    fullDrillBtn: document.getElementById("fullDrillBtn"),
    drillStatus: document.getElementById("drillStatus"),
    clearScenarioBtn: document.getElementById("clearScenarioBtn"),
    alarmList: document.getElementById("alarmList"),
    evacuateBtn: document.getElementById("evacuateBtn"),
    recoveryCheckBtn: document.getElementById("recoveryCheckBtn"),
    designModeBtn: document.getElementById("designModeBtn"),
    exportLayoutBtn: document.getElementById("exportLayoutBtn"),
    importLayoutBtn: document.getElementById("importLayoutBtn"),
    resetLayoutBtn: document.getElementById("resetLayoutBtn"),
    layoutFileInput: document.getElementById("layoutFileInput"),
    designHint: document.getElementById("designHint"),
    blockBoundaryRange: document.getElementById("blockBoundaryRange"),
    blockBoundaryValue: document.getElementById("blockBoundaryValue"),
    showBoard: document.getElementById("showBoard"),
    modeToggleBtn: document.getElementById("modeToggleBtn"),
    gameHud: document.getElementById("gameHud"),
    gameTime: document.getElementById("gameTime"),
    gameGuests: document.getElementById("gameGuests"),
    gameGoal: document.getElementById("gameGoal"),
    gameModal: document.getElementById("gameModal"),
    gameModalEyebrow: document.getElementById("gameModalEyebrow"),
    gameModalTitle: document.getElementById("gameModalTitle"),
    gameModalBody: document.getElementById("gameModalBody"),
    gamePrimaryBtn: document.getElementById("gamePrimaryBtn"),
    gameSecondaryBtn: document.getElementById("gameSecondaryBtn"),
  };

  // ---------- Game layer ----------
  // The player is the interlocking: block entries listed in manualSignals only
  // admit a vehicle after the player clears that signal. A cleared signal admits
  // exactly one vehicle and is NOT checked against occupancy: releasing into an
  // occupied block trips the real safety diagnostics and fails the shift.
  const LEVELS = [
    {
      id: "L1",
      number: 1,
      name: "Opening Night",
      brief:
        "First night with guests. Four vehicles, and two signals are yours: " +
        "<b>B1</b> (dispatch out of the station) and <b>B3</b> (into The Void). " +
        "Every other block runs on automatic. Watch for <b>yellow</b> blocks: " +
        "empty, but a vehicle already holds the reservation.",
      vehicles: 4,
      shiftSeconds: 180,
      arrivalsPerMinute: 48,
      manualSignals: ["B1", "B3"],
      // Balanced by bots (docs/GAME_DESIGN.md): late reaction ~78,
      // instant reaction 96, anticipating clears 120.
      stars: [72, 96, 114],
    },
  ];

  const game = {
    enabled: true,
    level: LEVELS[0],
    phase: "BRIEF", // BRIEF | RUNNING | RESULT
    timeLeft: 0,
    clearedSignals: new Set(),
    result: null, // { passed, stars, guests, reason }
  };

  function gameRunning() {
    return game.enabled && game.phase === "RUNNING";
  }

  function isManualSignal(blockId) {
    return gameRunning() && game.level.manualSignals.includes(blockId);
  }

  const CONFIG = {
    cruiseSpeed: 112,
    minGap: 92,
    cautionGap: 165,
    dispatchClearance: 185,
    stationDwellSeconds: 4.5,
    autoDispatchInterval: 7,
    vehicleRadius: 13,
    seatsPerVehicle: 6,
    reservationRequestDistance: 125,
    blockHoldBuffer: 34,
    maintenanceTransitSeconds: 2.8,
    initialQueue: 24,
  };

  let routeGraph = new window.DarkRideRouteGraph.RouteGraph(
    window.DarkRideRouteGraph.defaultLayout()
  );
  let route = routeGraph.mainlineCoordinates();

  const zones = [
    { name: "Load / Unload", x: 95, y: 555, w: 325, h: 105, fill: "rgba(41, 105, 124, 0.15)", stroke: "#28596a" },
    { name: "Scene 1 // The Gallery", x: 430, y: 405, w: 230, h: 175, fill: "rgba(88, 68, 119, 0.13)", stroke: "#574a70" },
    { name: "Scene 2 // Machine Hall", x: 700, y: 370, w: 285, h: 150, fill: "rgba(113, 73, 49, 0.12)", stroke: "#71503b" },
    { name: "Scene 3 // The Void", x: 715, y: 115, w: 265, h: 175, fill: "rgba(47, 73, 111, 0.14)", stroke: "#405b7d" },
    { name: "Finale", x: 250, y: 225, w: 300, h: 150, fill: "rgba(75, 104, 65, 0.12)", stroke: "#506d49" },
  ];

  let segments = [];
  let totalLength = 0;

  const DEFAULT_BLOCK_DEFINITIONS =
    window.DarkRideRouteGraph.defaultLayout().controlBlocks.map((block) => ({ ...block }));

  let blockDefinitions = routeGraph.controlBlocks.map((block) => ({ ...block }));
  let blocks = [];
  let maintenanceBay = { x: 82, y: 690 };

  function rebuildRouteGeometry() {
    route = routeGraph.mainlineCoordinates();
    segments = [];
    totalLength = 0;

    for (let i = 0; i < route.length - 1; i += 1) {
      const a = route[i];
      const b = route[i + 1];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      segments.push({ a, b, length, start: totalLength });
      totalLength += length;
    }

    blocks = blockDefinitions.map((block) => ({
      ...block,
      start: block.startRatio * totalLength,
      end: block.endRatio * totalLength,
    }));

    const maintenanceNode = routeGraph.node(routeGraph.maintenance.bayNodeId);
    maintenanceBay = { x: maintenanceNode.x, y: maintenanceNode.y };
  }

  rebuildRouteGeometry();

  let vehicles = [];
  let nextVehicleNumber = 1;
  let selectedVehicleId = null;
  let rideStopped = false;
  let rideStopSource = "NONE";
  let evacuationMode = false;
  let evacuatedGuests = 0;
  let designMode = false;
  let draggedNodeId = null;
  let autoDispatch = false;
  let autoDispatchClock = 0;
  let completedCycles = 0;
  let simulationSeconds = 0;
  let lastFrameTime = performance.now();
  const reservationTable = new window.DarkRideRouteGraph.ReservationTable();
  const blockReservations = reservationTable.reservations;
  const blockHoldLog = new Set();
  const lockedBlocks = reservationTable.locked;
  const safetyLatch = new Set();
  const safetyViolationFrames = new Map();

  let guestQueue = CONFIG.initialQueue;
  let guestsLoaded = 0;
  let guestCompletions = 0;
  let guestArrivalCarry = 0;
  let pendingScenario = null;
  let maintenanceBranchOwner = null;
  let fullDrill = {
    active: false,
    phase: "IDLE",
    targetVehicleId: null,
    timer: 0,
    cascadeObserved: false,
    result: null,
  };

  const showTimelines = [
    { zone: "Scene 1 // The Gallery", duration: 5.5 },
    { zone: "Scene 2 // Machine Hall", duration: 6.0 },
    { zone: "Scene 3 // The Void", duration: 7.0 },
    { zone: "Finale", duration: 5.0 },
  ];

  const showStates = new Map(
    showTimelines.map((show) => [show.zone, { phase: "IDLE", timer: 0, vehicleId: null }])
  );

  function assertRideStop(source, message) {
    rideStopped = true;
    rideStopSource = source;
    if (message) logEvent("STOP", message, "error");
  }

  function clearRideStop(source = "Operator") {
    if (!rideStopped) return true;

    if (rideStopSource === "SAFETY" && safetyLatch.size > 0) {
      logEvent("DENIED", "Safety stop cannot release while a safety violation is active.", "warn");
      return false;
    }

    if (rideStopSource === "EVACUATION" && evacuationMode) {
      logEvent("DENIED", "Use Recovery Check to exit evacuation mode.", "warn");
      return false;
    }

    rideStopped = false;
    rideStopSource = "NONE";
    logEvent("RECOVER", `Ride stop released by ${source}.`, "good");
    return true;
  }

  function activateShow(zoneName, vehicleId) {
    const timeline = showTimelines.find((show) => show.zone === zoneName);
    if (!timeline) return;

    const state = showStates.get(zoneName);
    state.phase = "ACTIVE";
    state.timer = timeline.duration;
    state.vehicleId = vehicleId;
    logEvent("SHOW", `${zoneName} active for ${vehicleId}.`, "good");
  }

  function updateShowControl(dt) {
    for (const timeline of showTimelines) {
      const state = showStates.get(timeline.zone);
      if (state.phase === "IDLE") continue;

      state.timer = Math.max(0, state.timer - dt);

      if (state.phase === "ACTIVE" && state.timer <= 0) {
        state.phase = "RESET";
        state.timer = 1.5;
        logEvent("SHOW", `${timeline.zone} resetting after ${state.vehicleId || "vehicle"}.`);
      } else if (state.phase === "RESET" && state.timer <= 0) {
        state.phase = "IDLE";
        state.vehicleId = null;
      }
    }
  }

  function setFullDrillPhase(phase, message) {
    fullDrill.phase = phase;
    fullDrill.timer = 0;
    if (message) logEvent("DRILL", message, phase === "FAILED" ? "error" : "good");
  }

  function failFullDrill(message) {
    fullDrill.active = false;
    fullDrill.result = "FAIL";
    setFullDrillPhase("FAILED", message);
    autoDispatch = false;
  }

  function startFullDrill() {
    pendingScenario = null;
    reservationTable.clear();
    blockHoldLog.clear();
    safetyLatch.clear();
    safetyViolationFrames.clear();
    evacuationMode = false;
    rideStopped = false;
    rideStopSource = "NONE";
    autoDispatch = true;

    for (const vehicle of vehicles) {
      if (vehicle.faulted) recoverVehicle(vehicle);
      vehicle.maintenanceRequested = false;
    }

    fullDrill = {
      active: true,
      phase: "ARM_FAULT",
      targetVehicleId: null,
      timer: 0,
      cascadeObserved: false,
      result: null,
    };

    pendingScenario = { type: "FAULT_ON_BLOCK", blockId: "B3" };
    logEvent("DRILL", "Full operations drill started. Waiting for next B3 entry.", "good");
  }

  function updateFullDrill(dt) {
    if (!fullDrill.active) return;

    fullDrill.timer += dt;

    if (safetyLatch.size > 0 || rideStopSource === "SAFETY") {
      failFullDrill("Full drill failed: safety system asserted a stop.");
      return;
    }

    if (fullDrill.timer > 180) {
      failFullDrill(`Full drill timed out in phase ${fullDrill.phase}.`);
      return;
    }

    if (fullDrill.phase === "ARM_FAULT") {
      const target = vehicles.find((vehicle) => vehicle.faulted);
      if (target) {
        fullDrill.targetVehicleId = target.id;
        setFullDrillPhase("WAIT_CASCADE", `${target.id} faulted in B3. Waiting for upstream cascade.`);
      }
      return;
    }

    if (fullDrill.phase === "WAIT_CASCADE") {
      const target = vehicles.find((vehicle) => vehicle.id === fullDrill.targetVehicleId);
      if (!target) {
        failFullDrill("Full drill failed: target vehicle disappeared.");
        return;
      }

      fullDrill.cascadeObserved = fullDrill.cascadeObserved || vehicles.some(
        (vehicle) =>
          vehicle.id !== target.id &&
          (vehicle.state === "BLOCK HOLD" || vehicle.state === "BLOCK APPROACH" || vehicle.state === "SPACING HOLD")
      );

      if (fullDrill.cascadeObserved && fullDrill.timer >= 2) {
        recoverVehicle(target);
        setFullDrillPhase("WAIT_RECOVERY", `${target.id} recovered. Waiting for traffic to normalize.`);
      }
      return;
    }

    if (fullDrill.phase === "WAIT_RECOVERY") {
      const target = vehicles.find((vehicle) => vehicle.id === fullDrill.targetVehicleId);
      const faulted = vehicles.some((vehicle) => vehicle.faulted);
      const held = vehicles.some((vehicle) => vehicle.state === "BLOCK HOLD");

      if (!faulted && !held && fullDrill.timer >= 2 && target) {
        target.maintenanceRequested = true;
        setFullDrillPhase("WAIT_MAINTENANCE", `${target.id} queued for maintenance diversion.`);
      }
      return;
    }

    if (fullDrill.phase === "WAIT_MAINTENANCE") {
      const target = vehicles.find((vehicle) => vehicle.id === fullDrill.targetVehicleId);
      if (!target) {
        failFullDrill("Full drill failed during maintenance routing.");
        return;
      }

      if (target.maintenanceState === "IN_BAY") {
        setFullDrillPhase("WAIT_RETURN", `${target.id} reached maintenance bay. Waiting for safe return window.`);
      }
      return;
    }

    if (fullDrill.phase === "WAIT_RETURN") {
      const target = vehicles.find((vehicle) => vehicle.id === fullDrill.targetVehicleId);
      if (!target) {
        failFullDrill("Full drill failed before return to service.");
        return;
      }

      if (target.maintenanceState === "IN_BAY" && stationClear() && !maintenanceBranchOwner) {
        if (reserveMaintenanceBranch(target)) {
          target.maintenanceState = "RETURNING";
          target.state = "RETURN TO SERVICE";
          logEvent("DRILL", `${target.id} automatically released from maintenance bay.`, "good");
        }
      }

      if (target.maintenanceState === "NONE" && target.dwellRemaining > 0) {
        fullDrill.active = false;
        fullDrill.result = "PASS";
        fullDrill.phase = "COMPLETE";
        autoDispatch = false;
        logEvent(
          "DRILL",
          `PASS: fault → cascade → recovery → maintenance → return completed with no safety violation.`,
          "good"
        );
      }
    }

  }

  function nowLabel() {
    const total = Math.floor(simulationSeconds);
    const minutes = Math.floor(total / 60).toString().padStart(2, "0");
    const seconds = (total % 60).toString().padStart(2, "0");
    return `T+${minutes}:${seconds}`;
  }

  function logEvent(type, message, severity = "") {
    const entry = document.createElement("div");
    entry.className = `log-entry ${severity}`.trim();
    entry.innerHTML = `
      <span class="log-time">${nowLabel()}</span>
      <span class="log-type">${type}</span>
      <span>${message}</span>
    `;
    ui.eventLog.prepend(entry);

    while (ui.eventLog.children.length > 180) {
      ui.eventLog.removeChild(ui.eventLog.lastChild);
    }
  }

  function normalizeDistance(distance) {
    return ((distance % totalLength) + totalLength) % totalLength;
  }

  function pointAtDistance(distance) {
    const d = normalizeDistance(distance);
    const segment = segments.find((item) => d >= item.start && d <= item.start + item.length) || segments[segments.length - 1];
    const t = Math.min(1, Math.max(0, (d - segment.start) / segment.length));
    return {
      x: segment.a.x + (segment.b.x - segment.a.x) * t,
      y: segment.a.y + (segment.b.y - segment.a.y) * t,
      heading: Math.atan2(segment.b.y - segment.a.y, segment.b.x - segment.a.x),
    };
  }

  function blockAtDistance(distance) {
    const d = normalizeDistance(distance);
    return blocks.find((block) => d >= block.start && d < block.end) || blocks[blocks.length - 1];
  }

  function nextBlock(block) {
    const nextDefinition = routeGraph.nextControlBlock(block.id);
    return nextDefinition
      ? blocks.find((candidate) => candidate.id === nextDefinition.id) || null
      : null;
  }

  function distanceToBlockEnd(distance, block) {
    const d = normalizeDistance(distance);
    return Math.max(0, block.end - d);
  }

  function blockOccupants(blockId) {
    return vehicles.filter(
      (vehicle) =>
        vehicle.maintenanceState === "NONE" &&
        blockAtDistance(vehicle.distance).id === blockId
    );
  }

  function mainlineVehicles() {
    return vehicles.filter((vehicle) => vehicle.maintenanceState === "NONE");
  }

  function loadVehicle(vehicle) {
    const capacity = Math.max(0, CONFIG.seatsPerVehicle - vehicle.onboardGuests);
    const loaded = Math.min(capacity, Math.floor(guestQueue));

    if (loaded <= 0) {
      logEvent("LOAD", `${vehicle.id} departed with no waiting guests.`, "warn");
      return 0;
    }

    vehicle.onboardGuests += loaded;
    guestQueue -= loaded;
    guestsLoaded += loaded;
    logEvent("LOAD", `${vehicle.id} loaded ${loaded} guest${loaded === 1 ? "" : "s"}.`, "good");
    return loaded;
  }

  function maintenancePoint(vehicle) {
    const [station, bay] = routeGraph.maintenanceCoordinates();
    const t = Math.max(0, Math.min(1, vehicle.maintenanceProgress));
    return {
      x: station.x + (bay.x - station.x) * t,
      y: station.y + (bay.y - station.y) * t,
      heading: Math.atan2(bay.y - station.y, bay.x - station.x),
    };
  }

  function maintenanceBayOccupied(exceptVehicleId = null) {
    return vehicles.some(
      (vehicle) =>
        vehicle.id !== exceptVehicleId &&
        (vehicle.maintenanceState === "TO_BAY" ||
          vehicle.maintenanceState === "IN_BAY" ||
          vehicle.maintenanceState === "RETURNING")
    );
  }

  function reserveMaintenanceBranch(vehicle) {
    if (!vehicle) return false;
    if (maintenanceBranchOwner && maintenanceBranchOwner !== vehicle.id) return false;

    maintenanceBranchOwner = vehicle.id;
    logEvent(
      "RESERVE",
      `${vehicle.id} reserved ${routeGraph.maintenance.edgeId} maintenance branch.`,
      "good"
    );
    return true;
  }

  function releaseMaintenanceBranch(vehicle) {
    if (vehicle && maintenanceBranchOwner === vehicle.id) {
      maintenanceBranchOwner = null;
      logEvent(
        "RELEASE",
        `${vehicle.id} released ${routeGraph.maintenance.edgeId} maintenance branch.`,
        "good"
      );
    }
  }

  function tryBeginMaintenanceDiversion(vehicle) {
    if (!vehicle || !vehicle.maintenanceRequested) return false;
    if (maintenanceBayOccupied(vehicle.id)) return false;
    if (!reserveMaintenanceBranch(vehicle)) return false;

    vehicle.maintenanceRequested = false;
    vehicle.maintenanceState = "TO_BAY";
    vehicle.maintenanceProgress = 0;
    vehicle.state = "TO MAINTENANCE";
    releaseVehicleReservation(vehicle);
    blockHoldLog.delete(vehicle.id);
    logEvent("SERVICE", `${vehicle.id} diverted through graph switch N0 to maintenance edge ${routeGraph.maintenance.edgeId}.`, "warn");
    return true;
  }

  function updateMaintenanceVehicle(vehicle, dt) {
    vehicle.speed = 0;
    vehicle.zoneName = "Maintenance Bay";
    vehicle.reservedBlockId = null;

    if (vehicle.maintenanceState === "TO_BAY") {
      vehicle.state = "TO MAINTENANCE";
      vehicle.maintenanceProgress = Math.min(
        1,
        vehicle.maintenanceProgress + dt / CONFIG.maintenanceTransitSeconds
      );

      if (vehicle.maintenanceProgress >= 1) {
        vehicle.maintenanceState = "IN_BAY";
        vehicle.state = "MAINTENANCE";
        releaseMaintenanceBranch(vehicle);
        logEvent("SERVICE", `${vehicle.id} secured in maintenance bay.`, "warn");
      }
      return;
    }

    if (vehicle.maintenanceState === "IN_BAY") {
      vehicle.state = "MAINTENANCE";
      return;
    }

    if (vehicle.maintenanceState === "RETURNING") {
      vehicle.state = "RETURN TO SERVICE";
      vehicle.maintenanceProgress = Math.max(
        0,
        vehicle.maintenanceProgress - dt / CONFIG.maintenanceTransitSeconds
      );

      if (vehicle.maintenanceProgress <= 0) {
        releaseMaintenanceBranch(vehicle);
        vehicle.maintenanceState = "NONE";
        vehicle.distance = 0;
        vehicle.dwellRemaining = CONFIG.stationDwellSeconds;
        vehicle.state = "STATION DWELL";
        vehicle.zoneName = "Load / Unload";
        logEvent("SERVICE", `${vehicle.id} merged from maintenance edge into N0 station for loading.`, "good");
      }
    }
  }

  function faultVehicle(vehicle, source = "Operator") {
    if (!vehicle || vehicle.faulted || vehicle.maintenanceState !== "NONE") return false;
    vehicle.faulted = true;
    vehicle.speed = 0;
    vehicle.state = "FAULT";
    releaseVehicleReservation(vehicle);
    blockHoldLog.delete(vehicle.id);
    logEvent("FAULT", `${vehicle.id} faulted by ${source}. Vehicle immobilized.`, "error");
    return true;
  }

  function recoverVehicle(vehicle) {
    if (!vehicle || !vehicle.faulted) return false;
    vehicle.faulted = false;
    vehicle.state = vehicle.dwellRemaining > 0 ? "STATION DWELL" : "RUNNING";
    updateBlockControl();
    logEvent("RECOVER", `${vehicle.id} fault cleared and vehicle returned to service.`, "good");
    return true;
  }

  function lockBlock(blockId, source = "Operator") {
    const existingOwner = reservationTable.lock(blockId);

    if (existingOwner) {
      const ownerVehicle = vehicles.find((vehicle) => vehicle.id === existingOwner);
      if (ownerVehicle && ownerVehicle.reservedBlockId === blockId) {
        ownerVehicle.reservedBlockId = null;
      }
      logEvent("REVOKE", `${blockId} reservation revoked from ${existingOwner} due to lockout.`, "warn");
    }

    logEvent("LOCKOUT", `${blockId} removed from service by ${source}.`, "warn");
  }

  function releaseVehicleReservation(vehicle) {
    if (!vehicle || !vehicle.reservedBlockId) return;
    reservationTable.release(vehicle.reservedBlockId, vehicle.id);
    vehicle.reservedBlockId = null;
  }

  function updateBlockControl() {
    for (const [blockId, vehicleId] of [...blockReservations.entries()]) {
      const vehicle = vehicles.find((candidate) => candidate.id === vehicleId);

      if (!vehicle || vehicle.faulted || vehicle.maintenanceState !== "NONE") {
        blockReservations.delete(blockId);
        if (vehicle && vehicle.reservedBlockId === blockId) {
          vehicle.reservedBlockId = null;
        }
        continue;
      }

      if (blockAtDistance(vehicle.distance).id === blockId) {
        blockReservations.delete(blockId);
        if (vehicle.reservedBlockId === blockId) {
          vehicle.reservedBlockId = null;
        }
      }
    }

    const candidates = vehicles
      .filter(
        (vehicle) =>
          !vehicle.faulted &&
          vehicle.maintenanceState === "NONE" &&
          vehicle.dwellRemaining <= 0
      )
      .map((vehicle) => {
        const current = blockAtDistance(vehicle.distance);
        return {
          vehicle,
          current,
          next: nextBlock(current),
          distanceToEnd: distanceToBlockEnd(vehicle.distance, current),
        };
      })
      .sort((a, b) => a.distanceToEnd - b.distanceToEnd);

    for (const candidate of candidates) {
      const { vehicle, next, distanceToEnd } = candidate;
      if (distanceToEnd > CONFIG.reservationRequestDistance) continue;
      if (vehicle.reservedBlockId === next.id && blockReservations.get(next.id) === vehicle.id) continue;

      if (isManualSignal(next.id)) {
        if (!game.clearedSignals.has(next.id) || lockedBlocks.has(next.id)) continue;

        // Player authority: admit this vehicle whatever the block holds.
        game.clearedSignals.delete(next.id);
        releaseVehicleReservation(vehicle);
        blockReservations.set(next.id, vehicle.id);
        vehicle.reservedBlockId = next.id;
        blockHoldLog.delete(vehicle.id);
        logEvent("SIGNAL", `${vehicle.id} admitted into ${next.id} // ${next.name} on your signal.`, "good");
        continue;
      }

      const occupants = blockOccupants(next.id).filter((occupant) => occupant.id !== vehicle.id);
      const owner = blockReservations.get(next.id);

      if (
        lockedBlocks.has(next.id) ||
        occupants.length > 0 ||
        (owner && owner !== vehicle.id)
      ) continue;

      releaseVehicleReservation(vehicle);
      if (!reservationTable.reserve(next.id, vehicle.id)) continue;
      vehicle.reservedBlockId = next.id;

      logEvent("RESERVE", `${vehicle.id} reserved ${next.id} // ${next.name}.`, "good");

      if (blockHoldLog.has(vehicle.id)) {
        blockHoldLog.delete(vehicle.id);
        logEvent("RELEASE", `${vehicle.id} released from block hold into ${next.id}.`, "good");
      }
    }
  }

  function vehicleHasNextBlockReservation(vehicle) {
    const current = blockAtDistance(vehicle.distance);
    const next = nextBlock(current);
    if (!next) return false;
    return vehicle.reservedBlockId === next.id && blockReservations.get(next.id) === vehicle.id;
  }

  function zoneAtPoint(point) {
    return zones.find((zone) =>
      point.x >= zone.x &&
      point.x <= zone.x + zone.w &&
      point.y >= zone.y &&
      point.y <= zone.y + zone.h
    ) || null;
  }

  function createVehicle(distance = 0, announce = true) {
    const id = `RV-${String(nextVehicleNumber).padStart(2, "0")}`;
    nextVehicleNumber += 1;

    const vehicle = {
      id,
      distance: normalizeDistance(distance),
      speed: 0,
      state: "RUNNING",
      faulted: false,
      dwellRemaining: 0,
      laps: 0,
      zoneName: "Transit",
      lastZoneName: null,
      blockId: blockAtDistance(distance).id,
      reservedBlockId: null,
      onboardGuests: 0,
      maintenanceRequested: false,
      maintenanceState: "NONE",
      maintenanceProgress: 0,
    };

    vehicles.push(vehicle);
    selectedVehicleId = id;

    if (announce) {
      loadVehicle(vehicle);
      logEvent("DISPATCH", `${id} released from Load / Unload.`, "good");
    }

    return vehicle;
  }

  function stationClear() {
    const station = blocks[0];
    const downstream = blocks[1];

    const stationOccupied = blockOccupants(station.id).length > 0;
    const downstreamOccupied = blockOccupants(downstream.id).length > 0;
    const downstreamReserved = blockReservations.has(downstream.id);
    const locked = lockedBlocks.has(station.id) || lockedBlocks.has(downstream.id);

    return !locked && !stationOccupied && !downstreamOccupied && !downstreamReserved;
  }

  function dispatchVehicle() {
    if (rideStopped) {
      logEvent("DENIED", "Dispatch blocked while ride stop is active.", "warn");
      return false;
    }

    if (!stationClear()) {
      logEvent("DENIED", "Dispatch lane occupied. Waiting for station clearance.", "warn");
      return false;
    }

    createVehicle(0, true);
    return true;
  }

  function getVehicleAhead(vehicle) {
    if (vehicles.length < 2) return null;

    let best = null;
    let bestGap = Infinity;

    for (const other of mainlineVehicles()) {
      if (other.id === vehicle.id) continue;
      const gap = normalizeDistance(other.distance - vehicle.distance);
      if (gap > 0.001 && gap < bestGap) {
        best = other;
        bestGap = gap;
      }
    }

    return best ? { vehicle: best, gap: bestGap } : null;
  }

  function updateVehicle(vehicle, dt) {
    if (rideStopped) {
      vehicle.speed = 0;
      return;
    }

    if (vehicle.maintenanceState !== "NONE") {
      updateMaintenanceVehicle(vehicle, dt);
      return;
    }

    if (vehicle.faulted) {
      vehicle.speed = 0;
      vehicle.state = "FAULT";
      return;
    }

    if (
      vehicle.maintenanceRequested &&
      blockAtDistance(vehicle.distance).id === "B0" &&
      vehicle.distance < 8
    ) {
      vehicle.speed = 0;

      if (tryBeginMaintenanceDiversion(vehicle)) {
        return;
      }

      vehicle.state = "MAINTENANCE HOLD";
      return;
    }

    if (vehicle.dwellRemaining > 0) {
      vehicle.dwellRemaining = Math.max(0, vehicle.dwellRemaining - dt);
      vehicle.speed = 0;
      vehicle.state = "STATION DWELL";

      if (vehicle.dwellRemaining === 0) {
        loadVehicle(vehicle);
        vehicle.state = "RUNNING";
        logEvent("DISPATCH", `${vehicle.id} station dwell complete; vehicle released.`, "good");
      }
      return;
    }

    const rideSpeedScale = Number(ui.speedRange.value) / 100;
    let targetSpeed = CONFIG.cruiseSpeed * rideSpeedScale;
    let spacingState = false;
    let blockState = "RUNNING";
    const currentBlock = blockAtDistance(vehicle.distance);
    const upcomingBlock = nextBlock(currentBlock);
    const boundaryDistance = distanceToBlockEnd(vehicle.distance, currentBlock);
    const hasReservation = vehicleHasNextBlockReservation(vehicle);
    const distanceToHold = Math.max(0, boundaryDistance - CONFIG.blockHoldBuffer);

    vehicle.blockId = currentBlock.id;

    if (!hasReservation) {
      if (distanceToHold <= 0.5) {
        targetSpeed = 0;
        blockState = "BLOCK HOLD";
      } else if (distanceToHold < 115) {
        targetSpeed = Math.min(targetSpeed, Math.max(10, distanceToHold * 1.25));
        blockState = "BLOCK APPROACH";
      }
    }

    const ahead = getVehicleAhead(vehicle);

    if (ahead) {
      if (ahead.gap <= CONFIG.minGap) {
        targetSpeed = 0;
        spacingState = true;
      } else if (ahead.gap < CONFIG.cautionGap) {
        const ratio = (ahead.gap - CONFIG.minGap) / (CONFIG.cautionGap - CONFIG.minGap);
        targetSpeed *= Math.max(0.15, ratio);
        spacingState = true;
      }
    }

    const acceleration = 95;
    if (vehicle.speed < targetSpeed) {
      vehicle.speed = Math.min(targetSpeed, vehicle.speed + acceleration * dt);
    } else {
      vehicle.speed = Math.max(targetSpeed, vehicle.speed - acceleration * 1.4 * dt);
    }

    vehicle.state = spacingState ? "SPACING HOLD" : blockState;

    const previousDistance = vehicle.distance;
    let movement = vehicle.speed * dt;

    if (!hasReservation) {
      const maxMovement = Math.max(0, boundaryDistance - CONFIG.blockHoldBuffer);

      if (movement >= maxMovement) {
        movement = maxMovement;
        vehicle.speed = 0;
        vehicle.state = "BLOCK HOLD";

        if (!blockHoldLog.has(vehicle.id)) {
          blockHoldLog.add(vehicle.id);
          logEvent(
            "HOLD",
            `${vehicle.id} holding in ${currentBlock.id}; ${upcomingBlock.id} unavailable.`,
            "warn"
          );
        }
      }
    }

    const rawNext = previousDistance + movement;

    if (rawNext >= totalLength) {
      vehicle.distance = rawNext - totalLength;
      vehicle.laps += 1;
      completedCycles += 1;
      guestCompletions += vehicle.onboardGuests;
      vehicle.onboardGuests = 0;
      vehicle.speed = 0;

      if (vehicle.maintenanceRequested) {
        vehicle.state = "MAINTENANCE HOLD";
        if (tryBeginMaintenanceDiversion(vehicle)) return;
        logEvent("HOLD", `${vehicle.id} waiting at station for maintenance branch/bay clearance.`, "warn");
        return;
      }

      vehicle.dwellRemaining = CONFIG.stationDwellSeconds;
      vehicle.state = "STATION DWELL";
      logEvent("ARRIVAL", `${vehicle.id} returned to Load / Unload after lap ${vehicle.laps}.`, "good");
    } else {
      vehicle.distance = rawNext;
    }

    const enteredBlock = blockAtDistance(vehicle.distance);
    vehicle.blockId = enteredBlock.id;

    if (enteredBlock.id !== currentBlock.id) {
      if (blockReservations.get(enteredBlock.id) === vehicle.id) {
        blockReservations.delete(enteredBlock.id);
      }
      vehicle.reservedBlockId = null;
      blockHoldLog.delete(vehicle.id);
      logEvent("BLOCK", `${vehicle.id} entered ${enteredBlock.id} // ${enteredBlock.name}.`);
    }

    const position = pointAtDistance(vehicle.distance);
    const zone = zoneAtPoint(position);
    const zoneName = zone ? zone.name : "Transit";
    vehicle.zoneName = zoneName;

    if (zoneName !== vehicle.lastZoneName) {
      if (zone) {
        logEvent("TRIGGER", `${vehicle.id} entered ${zone.name}.`);
        activateShow(zone.name, vehicle.id);
      }
      vehicle.lastZoneName = zoneName;
    }
  }

  function starsFor(level, guests) {
    return level.stars.filter((threshold) => guests >= threshold).length;
  }

  function endShift(reason) {
    const guests = guestCompletions;
    const stars = reason ? 0 : starsFor(game.level, guests);
    game.phase = "RESULT";
    game.result = { passed: !reason && stars > 0, stars, guests, reason: reason || null };
    game.clearedSignals.clear();
    if (!reason) assertRideStop("MANUAL", "Shift over. Ride closed for the night.");
    logEvent(
      "SHIFT",
      reason ? `Shift failed: ${reason}` : `Shift complete: ${guests} guests, ${stars} star(s).`,
      reason || stars === 0 ? "error" : "good"
    );
    renderGameModal();
  }

  function updateGame(dt) {
    if (!gameRunning()) return;

    if (rideStopped && rideStopSource === "SAFETY") {
      endShift("you released a vehicle into an occupied block. Safety stop.");
      return;
    }

    game.timeLeft = Math.max(0, game.timeLeft - dt);
    if (game.timeLeft <= 0) endShift(null);
  }

  function startLevel(level = game.level) {
    game.enabled = true;
    game.level = level;
    resetSimulation();
    ui.arrivalRateRange.value = String(level.arrivalsPerMinute);
    game.phase = "RUNNING";
    game.timeLeft = level.shiftSeconds;
    game.clearedSignals.clear();
    game.result = null;
    logEvent("SHIFT", `Level ${level.number}: ${level.name}. Shift started. Signals ${level.manualSignals.join(", ")} are yours.`, "good");
    renderGameModal();
    updateUi();
  }

  function showBrief(level = game.level) {
    game.enabled = true;
    game.level = level;
    game.phase = "BRIEF";
    game.result = null;
    resetSimulation();
    assertRideStop("MANUAL");
    renderGameModal();
    updateUi();
  }

  function setLabMode() {
    game.enabled = false;
    game.phase = "BRIEF";
    game.clearedSignals.clear();
    resetSimulation();
    renderGameModal();
    updateUi();
  }

  function renderGameModal() {
    document.body.classList.toggle("game-mode", game.enabled);
    ui.modeToggleBtn.textContent = game.enabled ? "Operations Lab" : "Play Game";
    ui.gameHud.classList.toggle("hidden", !gameRunning());

    const showModal = game.enabled && game.phase !== "RUNNING";
    ui.gameModal.classList.toggle("hidden", !showModal);
    if (!showModal) return;

    const level = game.level;
    ui.gameModalEyebrow.textContent = `LEVEL ${level.number}`;
    ui.gameModalTitle.textContent = level.name;

    if (game.phase === "BRIEF") {
      ui.gameModalBody.innerHTML = `
        <p>${level.brief}</p>
        <ul>
          <li>Click a <b>red signal</b> to clear it. It admits <b>one</b> vehicle, then goes red again.</li>
          <li>Never admit a vehicle into a block that is already occupied (red on the block board). That is a safety stop and the shift ends.</li>
          <li>Deliver guests before the ${Math.round(level.shiftSeconds / 60)}-minute shift ends.</li>
        </ul>
        <p>Goal: <b>${level.stars[0]}</b> guests for one star, ${level.stars[1]} for two, ${level.stars[2]} for three.</p>`;
      ui.gamePrimaryBtn.textContent = "Start Shift";
      return;
    }

    const result = game.result;
    const starsHtml = [0, 1, 2]
      .map((index) => `<span class="${index < result.stars ? "" : "off"}">★</span>`)
      .join("");
    ui.gameModalBody.innerHTML = `
      <div class="game-stars">${starsHtml}</div>
      <p class="${result.passed ? "game-result-pass" : "game-result-fail"}">
        ${result.reason ? `Shift failed: ${result.reason}` : result.passed ? "Shift complete." : "Shift over. Not enough guests delivered."}
      </p>
      <p>Guests delivered: <b>${result.guests}</b> (goal ${level.stars[0]}).</p>`;
    ui.gamePrimaryBtn.textContent = "Retry Shift";
  }

  function signalAtPoint(point) {
    if (!gameRunning()) return null;
    for (const blockId of game.level.manualSignals) {
      const block = blocks.find((candidate) => candidate.id === blockId);
      if (!block) continue;
      const lamp = signalLampPoint(block);
      if (Math.hypot(point.x - lamp.x, point.y - lamp.y) <= 24) return blockId;
    }
    return null;
  }

  function signalLampPoint(block) {
    const point = pointAtDistance(block.start);
    // Offset the lamp to the left of travel so it does not sit on the track.
    return {
      x: point.x + Math.cos(point.heading - Math.PI / 2) * 30,
      y: point.y + Math.sin(point.heading - Math.PI / 2) * 30,
    };
  }

  function vehicleWaitingFor(blockId) {
    return vehicles.some((vehicle) => {
      if (vehicle.faulted || vehicle.maintenanceState !== "NONE") return false;
      const current = blockAtDistance(vehicle.distance);
      const next = nextBlock(current);
      return next && next.id === blockId && vehicle.state === "BLOCK HOLD";
    });
  }

  function update(dt) {
    simulationSeconds += dt;
    updateShowControl(dt);

    const arrivalRate = Number(ui.arrivalRateRange.value);
    guestArrivalCarry += (arrivalRate * dt) / 60;
    const arrivals = Math.floor(guestArrivalCarry);
    if (arrivals > 0) {
      guestQueue += arrivals;
      guestArrivalCarry -= arrivals;
    }

    updateBlockControl();

    for (const vehicle of vehicles) {
      updateVehicle(vehicle, dt);
    }

    if (pendingScenario && pendingScenario.type === "FAULT_ON_BLOCK") {
      const target = blockOccupants(pendingScenario.blockId).find((vehicle) => !vehicle.faulted);
      if (target) {
        faultVehicle(target, "B3 cascade drill");
        pendingScenario = null;
      }
    }

    runSafetyDiagnostics();
    updateGame(dt);
    updateFullDrill(dt);

    if (autoDispatch && !rideStopped) {
      autoDispatchClock += dt;
      if (autoDispatchClock >= CONFIG.autoDispatchInterval) {
        if (stationClear()) {
          dispatchVehicle();
          autoDispatchClock = 0;
        }
      }
    }

    updateUi();
  }

  function drawBackground() {
    ctx.fillStyle = "#05090c";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.strokeStyle = "rgba(84, 114, 128, 0.08)";
    ctx.lineWidth = 1;

    for (let x = 0; x <= canvas.width; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }

    for (let y = 0; y <= canvas.height; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawZones() {
    for (const zone of zones) {
      ctx.save();
      ctx.fillStyle = zone.fill;
      ctx.strokeStyle = zone.stroke;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([7, 7]);
      ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
      ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
      ctx.setLineDash([]);

      ctx.fillStyle = "#758f9c";
      ctx.font = "700 12px ui-sans-serif, system-ui";
      ctx.fillText(zone.name.toUpperCase(), zone.x + 12, zone.y + 22);
      ctx.restore();
    }
  }

  function drawRoute() {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    ctx.beginPath();
    ctx.moveTo(route[0].x, route[0].y);
    for (let i = 1; i < route.length; i += 1) {
      ctx.lineTo(route[i].x, route[i].y);
    }

    ctx.strokeStyle = "#142a33";
    ctx.lineWidth = 22;
    ctx.stroke();

    ctx.strokeStyle = "#31515f";
    ctx.lineWidth = 2;
    ctx.setLineDash([9, 13]);
    ctx.stroke();
    ctx.setLineDash([]);

    for (let i = 0; i < route.length - 1; i += 1) {
      const point = route[i];
      ctx.beginPath();
      ctx.arc(point.x, point.y, designMode ? 7 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = designMode ? "#ffd66b" : "#5b7885";
      ctx.fill();

      if (designMode) {
        ctx.fillStyle = "#d9e8ee";
        ctx.font = "700 9px ui-sans-serif, system-ui";
        ctx.fillText(point.id || `N${i}`, point.x + 9, point.y - 8);
      }
    }

    ctx.restore();
  }

  function drawBlockControls() {
    ctx.save();
    ctx.font = "800 10px ui-sans-serif, system-ui";
    ctx.textAlign = "left";

    for (const block of blocks) {
      const point = pointAtDistance(block.start);
      const occupied = blockOccupants(block.id).length > 0;
      const reserved = blockReservations.has(block.id);
      const locked = lockedBlocks.has(block.id);
      const color = occupied ? "#ff6471" : locked ? "#b88ad4" : reserved ? "#ffd66b" : "#68d49a";

      ctx.save();
      ctx.translate(point.x, point.y);
      ctx.rotate(point.heading);
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, 14);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = color;
      ctx.fillText(block.id, point.x + 8, point.y - 9);
    }

    ctx.restore();
  }

  function drawGameSignals() {
    if (!gameRunning()) return;
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 180);

    ctx.save();
    for (const blockId of game.level.manualSignals) {
      const block = blocks.find((candidate) => candidate.id === blockId);
      if (!block) continue;

      const lamp = signalLampPoint(block);
      const cleared = game.clearedSignals.has(blockId);
      const waiting = !cleared && vehicleWaitingFor(blockId);
      const color = cleared ? "#68d49a" : "#ff4f5e";

      if (waiting) {
        ctx.strokeStyle = `rgba(255, 214, 107, ${0.35 + 0.55 * pulse})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(lamp.x, lamp.y, 19 + pulse * 5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = "#0a1418";
      ctx.strokeStyle = "#3b5866";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.fillStyle = "#e9f1f6";
      ctx.font = "800 11px ui-sans-serif, system-ui";
      ctx.textAlign = "center";
      ctx.fillText(blockId, lamp.x, lamp.y - 22);
    }
    ctx.restore();
  }

  function drawMaintenanceBay() {
    const [station, bay] = routeGraph.maintenanceCoordinates();

    ctx.save();
    ctx.strokeStyle = "#526270";
    ctx.lineWidth = 7;
    ctx.setLineDash([6, 7]);
    ctx.beginPath();
    ctx.moveTo(station.x, station.y);
    ctx.lineTo(bay.x, bay.y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "rgba(82, 98, 112, 0.12)";
    ctx.strokeStyle = "#526270";
    ctx.lineWidth = 2;
    ctx.fillRect(bay.x - 48, bay.y - 22, 96, 44);
    ctx.strokeRect(bay.x - 48, bay.y - 22, 96, 44);
    ctx.fillStyle = "#8ea3ad";
    ctx.font = "800 10px ui-sans-serif, system-ui";
    ctx.fillText("MAINT", bay.x - 24, bay.y + 4);
    ctx.restore();
  }

  function drawStationGate() {
    const start = route[0];

    ctx.save();
    ctx.strokeStyle = stationClear() ? "#5aae80" : "#b48b45";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(start.x - 8, start.y - 30);
    ctx.lineTo(start.x - 8, start.y + 30);
    ctx.stroke();

    ctx.fillStyle = "#8ea3ad";
    ctx.font = "700 11px ui-sans-serif, system-ui";
    ctx.fillText("DISPATCH", start.x - 42, start.y + 49);
    ctx.restore();
  }

  function drawVehicle(vehicle) {
    const point =
      vehicle.maintenanceState === "NONE"
        ? pointAtDistance(vehicle.distance)
        : maintenancePoint(vehicle);
    const selected = vehicle.id === selectedVehicleId;

    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(point.heading);

    if (selected) {
      ctx.beginPath();
      ctx.arc(0, 0, CONFIG.vehicleRadius + 8, 0, Math.PI * 2);
      ctx.strokeStyle = "#ffd66b";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle =
      vehicle.maintenanceState !== "NONE"
        ? "#a894bd"
        : vehicle.faulted
          ? "#ff6471"
          : "#83d7e8";
    ctx.strokeStyle =
      vehicle.maintenanceState !== "NONE"
        ? "#5b496c"
        : vehicle.faulted
          ? "#8d2730"
          : "#254f5a";
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.roundRect(-17, -12, 34, 24, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#081015";
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.lineTo(4, -5);
    ctx.lineTo(4, 5);
    ctx.closePath();
    ctx.fill();

    ctx.rotate(-point.heading);
    ctx.fillStyle = "#d9e8ee";
    ctx.font = "700 10px ui-sans-serif, system-ui";
    ctx.textAlign = "center";
    ctx.fillText(vehicle.id, 0, -24);

    ctx.restore();
  }

  function draw() {
    drawBackground();
    drawZones();
    drawRoute();
    drawMaintenanceBay();
    drawBlockControls();
    drawStationGate();

    for (const vehicle of vehicles) {
      drawVehicle(vehicle);
    }

    drawGameSignals();

    if (rideStopped && !(game.enabled && game.phase !== "RUNNING")) {
      ctx.save();
      ctx.fillStyle = "rgba(30, 4, 7, 0.35)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#ff8a94";
      ctx.font = "800 36px ui-sans-serif, system-ui";
      ctx.textAlign = "center";
      ctx.fillText("RIDE STOP ACTIVE", canvas.width / 2, 62);
      ctx.restore();
    }
  }

  function selectedVehicle() {
    return vehicles.find((vehicle) => vehicle.id === selectedVehicleId) || null;
  }

  function runSafetyDiagnostics() {
    const activeKeys = new Set();

    for (const block of blocks) {
      const occupants = blockOccupants(block.id);
      const overlapKey = `OVERLAP:${block.id}`;

      if (occupants.length > 1) {
        activeKeys.add(overlapKey);
        const frames = (safetyViolationFrames.get(overlapKey) || 0) + 1;
        safetyViolationFrames.set(overlapKey, frames);

        if (frames >= 3 && !safetyLatch.has(overlapKey)) {
          safetyLatch.add(overlapKey);
          assertRideStop("SAFETY");
          logEvent(
            "SAFETY",
            `${block.id} occupancy violation persisted: ${occupants.map((vehicle) => vehicle.id).join(", ")}. Safety stop asserted.`,
            "error"
          );
        }
      }

      const owner = blockReservations.get(block.id);
      const conflict = owner && occupants.some((vehicle) => vehicle.id !== owner);
      const conflictKey = `RESERVATION:${block.id}`;

      if (conflict) {
        activeKeys.add(conflictKey);
        const frames = (safetyViolationFrames.get(conflictKey) || 0) + 1;
        safetyViolationFrames.set(conflictKey, frames);

        if (frames >= 3 && !safetyLatch.has(conflictKey)) {
          safetyLatch.add(conflictKey);
          assertRideStop("SAFETY");
          logEvent(
            "SAFETY",
            `${block.id} reservation conflict persisted. Safety stop asserted.`,
            "error"
          );
        }
      }
    }

    for (const key of [...safetyViolationFrames.keys()]) {
      if (!activeKeys.has(key)) {
        safetyViolationFrames.delete(key);
        safetyLatch.delete(key);
      }
    }
  }

  function renderBlockBoard() {
    ui.blockBoard.innerHTML = blocks.map((block) => {
      const occupants = blockOccupants(block.id);
      const reservedBy = blockReservations.get(block.id);
      const locked = lockedBlocks.has(block.id);
      const status = occupants.length > 0
        ? "occupied"
        : locked
          ? "locked"
          : reservedBy
            ? "reserved"
            : "clear";
      const detail = occupants.length > 0
        ? `OCC: ${occupants.map((vehicle) => vehicle.id).join(", ")}`
        : locked
          ? "OPERATOR LOCKOUT"
          : reservedBy
            ? `RES: ${reservedBy}`
            : "AVAILABLE";

      return `<div class="block-card ${status}">
        <strong>${block.id} // ${block.name}</strong>
        <span>${detail}</span>
      </div>`;
    }).join("");
  }

  function renderAlarms() {
    const alarms = [];

    for (const vehicle of vehicles) {
      if (vehicle.faulted) alarms.push({ text: `${vehicle.id} FAULT`, warn: false });
      if (vehicle.maintenanceRequested) alarms.push({ text: `${vehicle.id} MAINTENANCE REQUEST`, warn: true });
    }

    for (const blockId of lockedBlocks) {
      alarms.push({ text: `${blockId} OPERATOR LOCKOUT`, warn: true });
    }

    if (pendingScenario) alarms.push({ text: "B3 CASCADE DRILL ARMED", warn: true });
    if (maintenanceBranchOwner) {
      alarms.push({ text: `${routeGraph.maintenance.edgeId} RESERVED // ${maintenanceBranchOwner}`, warn: true });
    }
    for (const key of safetyLatch) alarms.push({ text: `SAFETY ${key}`, warn: false });
    if (evacuationMode) alarms.push({ text: `EVACUATION ACTIVE // ${evacuatedGuests} guests evacuated`, warn: false });
    if (rideStopped) alarms.push({ text: `${rideStopSource} RIDE STOP ACTIVE`, warn: false });

    ui.alarmList.innerHTML = alarms.length
      ? alarms.map((alarm) => `<div class="alarm-item ${alarm.warn ? "warn" : ""}">${alarm.text}</div>`).join("")
      : "No active alarms.";
  }

  function syncBlockBoundaryControl() {
    const index = blockDefinitions.findIndex((block) => block.id === ui.blockSelect.value);
    const current = blockDefinitions[index];

    if (!current || index < 0 || index >= blockDefinitions.length - 1) {
      ui.blockBoundaryRange.disabled = true;
      ui.blockBoundaryValue.textContent = "Loop end";
      return;
    }

    ui.blockBoundaryRange.disabled = !designMode;
    ui.blockBoundaryRange.value = String(Math.round(current.endRatio * 100));
    ui.blockBoundaryValue.textContent = `${Math.round(current.endRatio * 100)}%`;
  }

  function renderShowBoard() {
    ui.showBoard.innerHTML = showTimelines.map((timeline) => {
      const state = showStates.get(timeline.zone);
      const detail = state.phase === "IDLE"
        ? "Ready"
        : `${state.phase} // ${state.vehicleId || "reset"} // ${state.timer.toFixed(1)}s`;
      return `<div class="show-cue ${state.phase.toLowerCase()}">
        <span>${timeline.zone}</span>
        <strong>${detail}</strong>
      </div>`;
    }).join("");
  }

  function updateUi() {
    const selected = selectedVehicle();
    const faultCount = vehicles.filter((vehicle) => vehicle.faulted).length;

    ui.dispatchBtn.disabled = rideStopped || evacuationMode || !stationClear();
    ui.rideStopBtn.textContent = rideStopped
      ? rideStopSource === "SAFETY"
        ? "Release Safety Stop"
        : rideStopSource === "EVACUATION"
          ? "Evacuation Active"
          : "Release Ride Stop"
      : "Ride Stop";
    ui.rideStopBtn.disabled = rideStopSource === "EVACUATION";
    ui.evacuateBtn.disabled = evacuationMode;
    ui.recoveryCheckBtn.disabled = !evacuationMode;
    ui.autoDispatchBtn.textContent = `Auto Dispatch: ${autoDispatch ? "ON" : "OFF"}`;
    ui.speedValue.textContent = `${ui.speedRange.value}%`;

    if (evacuationMode) {
      ui.systemStatus.textContent = "EVACUATION";
      ui.systemStatus.classList.add("stop");
    } else if (rideStopped) {
      ui.systemStatus.textContent = rideStopSource === "SAFETY" ? "SAFETY STOP" : "RIDE STOP";
      ui.systemStatus.classList.add("stop");
    } else if (faultCount > 0) {
      ui.systemStatus.textContent = "SYSTEM DEGRADED";
      ui.systemStatus.classList.add("stop");
    } else {
      ui.systemStatus.textContent = "SYSTEM NORMAL";
      ui.systemStatus.classList.remove("stop");
    }

    ui.activeMetric.textContent = String(mainlineVehicles().length);
    ui.completedMetric.textContent = String(completedCycles);
    ui.faultMetric.textContent = String(faultCount);
    ui.queueMetric.textContent = String(Math.floor(guestQueue));
    ui.loadedMetric.textContent = String(guestsLoaded);
    ui.arrivalRateValue.textContent = `${ui.arrivalRateRange.value}/min`;

    const throughput = simulationSeconds >= 30
      ? Math.round(guestCompletions / (simulationSeconds / 3600))
      : 0;
    ui.throughputMetric.textContent = String(throughput);

    if (gameRunning()) {
      const seconds = Math.ceil(game.timeLeft);
      ui.gameTime.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
      ui.gameTime.classList.toggle("urgent", seconds <= 20);
      ui.gameGuests.textContent = String(guestCompletions);
      const nextStar = game.level.stars.find((threshold) => guestCompletions < threshold);
      ui.gameGoal.textContent = nextStar
        ? `${nextStar} for ${game.level.stars.indexOf(nextStar) + 1}★`
        : "3★ reached";
    }

    renderBlockBoard();
    renderAlarms();
    renderShowBoard();
    ui.fullDrillBtn.disabled = fullDrill.active;
    ui.drillStatus.textContent = fullDrill.active
      ? `Full drill: ${fullDrill.phase.replaceAll("_", " ")} // ${fullDrill.timer.toFixed(1)}s`
      : fullDrill.result === "PASS"
        ? "Full drill PASS. Control system survived the complete scenario."
        : fullDrill.result === "FAIL"
          ? `Full drill FAIL at ${fullDrill.phase}.`
          : "Full drill idle.";
    ui.designModeBtn.textContent = `Design Mode: ${designMode ? "ON" : "OFF"}`;
    ui.designHint.textContent = designMode
      ? "Drag gold route nodes. Design mode holds the ride stopped."
      : "Design mode off. Vehicles own the floor.";
    canvas.parentElement.classList.toggle("design-active", designMode);
    syncBlockBoundaryControl();

    if (!selected) {
      ui.vehicleEmpty.classList.remove("hidden");
      ui.vehicleTelemetry.classList.add("hidden");
      return;
    }

    ui.vehicleEmpty.classList.add("hidden");
    ui.vehicleTelemetry.classList.remove("hidden");
    ui.vehicleId.textContent = selected.id;
    ui.vehicleState.textContent = selected.state;
    ui.vehicleSpeed.textContent = `${Math.round(selected.speed)} px/s`;
    ui.vehicleZone.textContent = selected.zoneName;
    const selectedBlock =
      selected.maintenanceState === "NONE" ? blockAtDistance(selected.distance) : null;
    ui.vehicleBlock.textContent = selectedBlock
      ? `${selectedBlock.id} // ${selectedBlock.name}`
      : "SERVICE BAY";
    ui.vehicleReservation.textContent = selected.reservedBlockId || "None";
    ui.vehicleOnboard.textContent = `${selected.onboardGuests}/${CONFIG.seatsPerVehicle}`;
    ui.vehicleLap.textContent = String(selected.laps);
    ui.faultBtn.disabled = selected.faulted || selected.maintenanceState !== "NONE";
    ui.recoverBtn.disabled = !selected.faulted;
    ui.maintenanceBtn.disabled =
      selected.faulted ||
      selected.maintenanceRequested ||
      selected.maintenanceState !== "NONE";
    ui.returnServiceBtn.disabled =
      selected.maintenanceState !== "IN_BAY" || !stationClear();
  }

  function selectVehicleFromPointer(event) {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height;

    let hit = null;
    let hitDistance = Infinity;

    for (const vehicle of vehicles) {
      const point = pointAtDistance(vehicle.distance);
      const distance = Math.hypot(x - point.x, y - point.y);
      if (distance <= 26 && distance < hitDistance) {
        hit = vehicle;
        hitDistance = distance;
      }
    }

    if (hit) {
      selectedVehicleId = hit.id;
      logEvent("SELECT", `${hit.id} selected for telemetry.`);
      updateUi();
    }
  }

  function resetSimulation() {
    vehicles = [];
    nextVehicleNumber = 1;
    selectedVehicleId = null;
    rideStopped = false;
    rideStopSource = "NONE";
    evacuationMode = false;
    evacuatedGuests = 0;
    designMode = false;
    draggedNodeId = null;
    autoDispatch = false;
    autoDispatchClock = 0;
    completedCycles = 0;
    simulationSeconds = 0;
    guestQueue = CONFIG.initialQueue;
    guestsLoaded = 0;
    guestCompletions = 0;
    guestArrivalCarry = 0;
    pendingScenario = null;
    maintenanceBranchOwner = null;
    fullDrill = {
      active: false,
      phase: "IDLE",
      targetVehicleId: null,
      timer: 0,
      cascadeObserved: false,
      result: null,
    };
    reservationTable.clear();
    blockHoldLog.clear();
    safetyLatch.clear();
    safetyViolationFrames.clear();
    for (const state of showStates.values()) {
      state.phase = "IDLE";
      state.timer = 0;
      state.vehicleId = null;
    }
    ui.arrivalRateRange.value = "24";
    ui.eventLog.innerHTML = "";

    // The lab keeps its original three-vehicle seeding. Game levels seed their
    // own fleet, one vehicle per distinct block so the shift starts legal.
    const seeded = game.enabled && game.level.vehicles !== 3
      ? Array.from({ length: Math.min(game.level.vehicles, blocks.length) }, (_, index) => {
          const block = blocks[Math.floor((index * blocks.length) / game.level.vehicles)];
          return createVehicle(index === 0 ? 0 : block.start + 12, false);
        })
      : [
          createVehicle(0, false),
          createVehicle(totalLength * 0.34, false),
          createVehicle(totalLength * 0.68, false),
        ];

    for (const vehicle of seeded) {
      vehicle.onboardGuests = CONFIG.seatsPerVehicle;
      guestsLoaded += CONFIG.seatsPerVehicle;
    }

    selectedVehicleId = seeded[0].id;
    logEvent("SYSTEM", `Simulation initialized with ${seeded.length} ride vehicles.`, "good");
    logEvent("SYSTEM", "Ride control online. Manual dispatch available when station is clear.");
    updateUi();
  }

  ui.dispatchBtn.addEventListener("click", dispatchVehicle);

  ui.autoDispatchBtn.addEventListener("click", () => {
    autoDispatch = !autoDispatch;
    autoDispatchClock = 0;
    logEvent("AUTO", `Automatic dispatch ${autoDispatch ? "enabled" : "disabled"}.`, autoDispatch ? "good" : "");
    updateUi();
  });

  ui.rideStopBtn.addEventListener("click", () => {
    if (rideStopped) {
      clearRideStop("Operator");
    } else {
      assertRideStop("MANUAL", "Manual ride stop activated. All vehicle motion inhibited.");
    }
    updateUi();
  });

  ui.resetBtn.addEventListener("click", resetSimulation);

  ui.faultBtn.addEventListener("click", () => {
    faultVehicle(selectedVehicle());
    updateUi();
  });

  ui.recoverBtn.addEventListener("click", () => {
    recoverVehicle(selectedVehicle());
    updateUi();
  });

  ui.maintenanceBtn.addEventListener("click", () => {
    const vehicle = selectedVehicle();
    if (!vehicle || vehicle.faulted || vehicle.maintenanceState !== "NONE") return;
    vehicle.maintenanceRequested = true;
    logEvent("SERVICE", `${vehicle.id} will divert to maintenance at next station arrival.`, "warn");
    updateUi();
  });

  ui.returnServiceBtn.addEventListener("click", () => {
    const vehicle = selectedVehicle();
    if (!vehicle || vehicle.maintenanceState !== "IN_BAY") return;

    if (!stationClear()) {
      logEvent("DENIED", `${vehicle.id} return blocked; station path is unavailable.`, "warn");
      return;
    }

    if (!reserveMaintenanceBranch(vehicle)) {
      logEvent("DENIED", `${vehicle.id} return blocked; maintenance branch is reserved.`, "warn");
      return;
    }

    vehicle.maintenanceState = "RETURNING";
    vehicle.state = "RETURN TO SERVICE";
    logEvent("SERVICE", `${vehicle.id} released from maintenance bay onto graph edge ${routeGraph.maintenance.edgeId}.`, "good");
    updateUi();
  });

  ui.toggleBlockLockBtn.addEventListener("click", () => {
    const blockId = ui.blockSelect.value;

    if (lockedBlocks.has(blockId)) {
      reservationTable.unlock(blockId);
      logEvent("LOCKOUT", `${blockId} returned to service.`, "good");
    } else {
      lockBlock(blockId);
    }

    updateBlockControl();
    updateUi();
  });

  ui.scenarioCascadeBtn.addEventListener("click", () => {
    pendingScenario = { type: "FAULT_ON_BLOCK", blockId: "B3" };
    autoDispatch = true;
    logEvent("SCENARIO", "B3 cascade drill armed. Next vehicle entering B3 will fault.", "warn");
    updateUi();
  });

  ui.scenarioJamBtn.addEventListener("click", () => {
    lockBlock("B1", "downstream jam scenario");
    logEvent("SCENARIO", "B1 downstream station lockout applied.", "warn");
    updateUi();
  });

  ui.scenarioSurgeBtn.addEventListener("click", () => {
    ui.arrivalRateRange.value = "60";
    autoDispatch = true;
    logEvent("SCENARIO", "Guest surge active: arrivals set to 60/min with auto dispatch enabled.", "warn");
    updateUi();
  });

  ui.fullDrillBtn.addEventListener("click", () => {
    startFullDrill();
    updateUi();
  });

  ui.clearScenarioBtn.addEventListener("click", () => {
    pendingScenario = null;
    fullDrill.active = false;
    fullDrill.phase = "IDLE";
    fullDrill.result = null;
    fullDrill.targetVehicleId = null;
    fullDrill.timer = 0;
    fullDrill.cascadeObserved = false;
    reservationTable.clear();
    autoDispatch = false;
    rideStopped = false;
    rideStopSource = "NONE";
    evacuationMode = false;
    safetyLatch.clear();
    safetyViolationFrames.clear();

    for (const vehicle of vehicles) {
      if (vehicle.faulted) recoverVehicle(vehicle);
    }

    logEvent("SCENARIO", "Scenario controls cleared and normal operations restored.", "good");
    updateUi();
  });

  ui.evacuateBtn.addEventListener("click", () => {
    if (evacuationMode) return;

    evacuationMode = true;
    autoDispatch = false;
    evacuatedGuests = 0;

    for (const vehicle of vehicles) {
      evacuatedGuests += vehicle.onboardGuests;
      vehicle.onboardGuests = 0;
      if (vehicle.maintenanceState === "NONE") {
        vehicle.state = "EVACUATED";
      }
    }

    assertRideStop("EVACUATION");
    logEvent("EVAC", `Ride evacuation initiated. ${evacuatedGuests} onboard guests cleared from ride vehicles.`, "error");
    updateUi();
  });

  ui.recoveryCheckBtn.addEventListener("click", () => {
    if (!evacuationMode) return;

    const faults = vehicles.filter((vehicle) => vehicle.faulted);
    runSafetyDiagnostics();

    if (faults.length > 0 || safetyLatch.size > 0) {
      logEvent(
        "RECOVERY",
        `Recovery check failed: ${faults.length} vehicle fault(s), ${safetyLatch.size} safety violation(s).`,
        "warn"
      );
      updateUi();
      return;
    }

    evacuationMode = false;
    rideStopped = false;
    rideStopSource = "NONE";

    for (const vehicle of vehicles) {
      if (vehicle.maintenanceState === "NONE") {
        vehicle.state = vehicle.dwellRemaining > 0 ? "STATION DWELL" : "RUNNING";
      }
    }

    logEvent("RECOVERY", "Evacuation recovery check passed. Ride returned to controlled operation.", "good");
    updateUi();
  });

  ui.blockSelect.addEventListener("change", () => {
    syncBlockBoundaryControl();
  });

  ui.blockBoundaryRange.addEventListener("input", () => {
    if (!designMode) return;

    const index = blockDefinitions.findIndex((block) => block.id === ui.blockSelect.value);
    if (index < 0 || index >= blockDefinitions.length - 1) return;

    const current = blockDefinitions[index];
    const requested = Number(ui.blockBoundaryRange.value) / 100;

    if (!routeGraph.setControlBoundary(current.id, requested)) return;

    blockDefinitions = routeGraph.controlBlocks.map((block) => ({ ...block }));
    rebuildRouteGeometry();
    syncBlockBoundaryControl();
  });

  ui.blockBoundaryRange.addEventListener("change", () => {
    if (!designMode) return;
    const index = blockDefinitions.findIndex((block) => block.id === ui.blockSelect.value);
    if (index < 0 || index >= blockDefinitions.length - 1) return;
    logEvent(
      "DESIGN",
      `${blockDefinitions[index].id}/${blockDefinitions[index + 1].id} boundary moved to ${Math.round(blockDefinitions[index].endRatio * 100)}%.`
    );
  });

  ui.designModeBtn.addEventListener("click", () => {
    designMode = !designMode;

    if (designMode) {
      assertRideStop("DESIGN");
      logEvent("DESIGN", "Design mode enabled. Drag route nodes to reshape the mainline.", "warn");
    } else if (rideStopSource === "DESIGN") {
      rideStopped = false;
      rideStopSource = "NONE";
      logEvent("DESIGN", "Design mode disabled. Ride stop released.", "good");
    }

    updateUi();
  });

  ui.exportLayoutBtn.addEventListener("click", () => {
    const payload = {
      schema: "dark-ride-layout",
      version: 1,
      routeGraph: routeGraph.toJSON(),
      blocks: blockDefinitions.map((block) => ({ ...block })),
      zones: zones.map((zone) => ({ ...zone })),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "dark-ride-layout.json";
    link.click();
    URL.revokeObjectURL(url);
    logEvent("LAYOUT", "Ride layout exported.", "good");
  });

  ui.importLayoutBtn.addEventListener("click", () => {
    ui.layoutFileInput.value = "";
    ui.layoutFileInput.click();
  });

  ui.layoutFileInput.addEventListener("change", async () => {
    const file = ui.layoutFileInput.files && ui.layoutFileInput.files[0];
    if (!file) return;

    try {
      const data = JSON.parse(await file.text());
      if (data.schema !== "dark-ride-layout" || !data.routeGraph) {
        throw new Error("Unsupported layout file.");
      }

      routeGraph.load(data.routeGraph);
      if (
        Array.isArray(data.blocks) &&
        data.blocks.length === DEFAULT_BLOCK_DEFINITIONS.length &&
        (!routeGraph.controlBlocks || routeGraph.controlBlocks.length === 0)
      ) {
        routeGraph.setControlBlocks(data.blocks);
      }

      blockDefinitions = routeGraph.controlBlocks.map((block) => ({ ...block }));
      rebuildRouteGeometry();
      resetSimulation();
      logEvent("LAYOUT", `Imported ${file.name}.`, "good");
    } catch (error) {
      logEvent("LAYOUT", `Import failed: ${error.message}`, "error");
    }

    updateUi();
  });

  ui.resetLayoutBtn.addEventListener("click", () => {
    routeGraph.load(window.DarkRideRouteGraph.defaultLayout());
    blockDefinitions = routeGraph.controlBlocks.map((block) => ({ ...block }));
    rebuildRouteGeometry();
    resetSimulation();
    logEvent("LAYOUT", "Default route graph restored.", "good");
    updateUi();
  });

  ui.clearLogBtn.addEventListener("click", () => {
    ui.eventLog.innerHTML = "";
  });

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (!designMode) return;
    const point = canvasPoint(event);
    const node = routeGraph.closestMainlineNode(point.x, point.y, 34);
    if (!node) return;

    draggedNodeId = node.id;
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!designMode || !draggedNodeId) return;
    const point = canvasPoint(event);
    routeGraph.setNodePosition(
      draggedNodeId,
      Math.max(30, Math.min(canvas.width - 30, point.x)),
      Math.max(30, Math.min(canvas.height - 30, point.y))
    );
    rebuildRouteGeometry();

    for (const vehicle of vehicles) {
      vehicle.distance = normalizeDistance(vehicle.distance);
    }
  });

  canvas.addEventListener("pointerup", (event) => {
    if (!designMode || !draggedNodeId) return;
    logEvent("DESIGN", `${draggedNodeId} waypoint moved.`);
    draggedNodeId = null;
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    updateUi();
  });

  canvas.addEventListener("click", (event) => {
    if (designMode) return;

    const signal = signalAtPoint(canvasPoint(event));
    if (signal) {
      if (game.clearedSignals.has(signal)) {
        game.clearedSignals.delete(signal);
        logEvent("SIGNAL", `${signal} returned to red.`);
      } else {
        game.clearedSignals.add(signal);
        logEvent("SIGNAL", `${signal} cleared for one vehicle.`, "good");
      }
      return;
    }

    selectVehicleFromPointer(event);
  });

  ui.modeToggleBtn.addEventListener("click", () => {
    if (game.enabled) setLabMode();
    else showBrief();
  });

  ui.gamePrimaryBtn.addEventListener("click", () => startLevel());
  ui.gameSecondaryBtn.addEventListener("click", setLabMode);

  // Test / debug hook. Lets automated tests drive the game deterministically.
  window.DarkRideGame = {
    levels: LEVELS,
    state: () => ({
      phase: game.phase,
      enabled: game.enabled,
      timeLeft: game.timeLeft,
      guests: guestCompletions,
      result: game.result,
      cleared: [...game.clearedSignals],
      waiting: game.level.manualSignals.filter((id) => vehicleWaitingFor(id)),
      occupied: Object.fromEntries(blocks.map((block) => [block.id, blockOccupants(block.id).length])),
      reserved: Object.fromEntries(blocks.map((block) => [block.id, blockReservations.get(block.id) || null])),
      lamps: Object.fromEntries(
        game.level.manualSignals
          .map((id) => blocks.find((block) => block.id === id))
          .filter(Boolean)
          .map((block) => [block.id, signalLampPoint(block)])
      ),
    }),
    start: (index = 0) => startLevel(LEVELS[index]),
    clear: (blockId) => game.clearedSignals.add(blockId),
    step: (seconds, dt = 1 / 60) => {
      for (let t = 0; t < seconds; t += dt) update(dt);
    },
  };

  function frame(timestamp) {
    const rawDt = (timestamp - lastFrameTime) / 1000;
    const dt = Math.min(0.05, Math.max(0, rawDt));
    lastFrameTime = timestamp;

    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  showBrief(LEVELS[0]);
  requestAnimationFrame((timestamp) => {
    lastFrameTime = timestamp;
    frame(timestamp);
  });
})();
