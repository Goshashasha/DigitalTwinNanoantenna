# PHz Digital Twin — implementation specification

## 1. Scope and acceptance
Create a local scientific desktop-style web application for a conceptual digital twin of a petahertz electronics research installation. The chosen feature is **one waveguide-integrated bow-tie nanoantenna pair**, not an array or the whole processor. Exactly two user modes: Modeling (offline virtual design) and Experimental (connected device concept, mocked in this prototype). Calibration, control, maintenance and slow/fast computation are internal functions, never third modes. All prototype data and physics proxies must be explicitly labelled synthetic. No physical equipment is controlled by the prototype.

## 2. Design language
Adobe-inspired professional dark workspace: neutral gray surfaces, 1px dark separators, zero corner radii, compact typography, blue active selection, amber warnings, red critical status. Top mode switch, left contextual parameters, center antenna viewport and plots simultaneously, right inspector, event log and bottom status line. Desktop first, responsive fallback. Use English UI labels and SI units. Avoid marketing cards, glassmorphism, oversized headings, decorative gradients. Field heatmaps may use scientific gradients. Keyboard-accessible inputs, readable axes, legends, units and provenance.

## 3. Modeling Mode
No real device, no control commands. Allow editing gap, length, tip radius, metal, wavelength, intensity/pulse energy, duration, CEP, polarization, repetition rate, pulse count and hypothetical wear. Future extension: independently editable emitter/collector geometry, thickness, opening angle, substrate/waveguide geometry, dispersive optical constants, work function and mesh settings. Keep energy and field inputs physically consistent when actual beam parameters are known.

Show geometry, reference field, total field, induced field, surface charge/plasmonic response, enhancement, time slice. Display waveform, directional emission, CEP response, resonance spectrum and hypothetical wear comparisons. Parameter changes must affect relevant plots and visible geometry/field. Distinguish induced field from plasmon-only field. Do not add plasmon enhancement again to a total field calculated with dispersive metal.

Exposure N and repetition rate define exposure duration. No calibrated N-to-wear relation exists. The supplied demo uses independent hypothetical wear severity; changing N updates exposure bookkeeping only. For a future illustrative N-driven scenario, require explicit scenario assumptions and label as synthetic, never as a lifetime prediction. Model physical wear via hypothetical gap/tip/material changes, not inferred geometry. Save and export design configurations.

## 4. Experimental Mode
Only two physical sources: laser system parameters/reference and antenna photocurrent. Load saved asset passport, connect mock adapters, calibrate, configure targets, start, monitor, stop, save. Display fixed registered geometry and last model field, not measured fields or inferred shape. Show model vs measured current, CEP and CEO deviations, sensitivity, functional degradation, calibration status, control events and histories. Control targets and tolerances are user-defined. CEP is a circular phase; for nonzero CEO compare against phase trajectory, not a fixed instantaneous CEP at every pulse. CEO is frequency in Hz, not optical carrier frequency. Prototype simplifies this to phase offsets at a common reference time.

### 4.1 Fast and slow loops
Slow: compute or retrieve reference response from geometry/material/laser conditions; update on meaningful changes and after calibration. Fast: process photocurrent, estimate CEP/CEO using calibrated reference, compare against targets and predicted response; apply permitted corrections, confirm result via subsequent measurement and log. Do not run FDTD in the fast loop. Prototype uses synthetic known disturbance values, not genuine inverse phase extraction.

### 4.2 Calibration and diagnosis
Trigger at connection, user-defined intervals and substantial model/measurement residuals. Pause automatic correction during calibration. Use known independently confirmed reference conditions, estimate amplitude and phase response, verify confidence, store snapshot. A single current amplitude cannot uniquely distinguish laser drift from wear or recover absolute CEP. Actual reference/quadrature feasibility must be established. If calibration unavailable or invalid, block auto correction. Functional degradation is relative loss of calibrated sensitivity under matched conditions; never claim to recover material properties or geometry from scalar current alone. In the prototype loss injection represents a mock change in true sensitivity. Future implementation must derive it from actual calibrated observations, not hidden state.

### 4.3 Control and safety
Configure target CEP/CEO, tolerances, maintenance threshold, critical threshold, calibration interval. Auto correction when qualified measurement exceeds tolerance; log pre/post values, notify operator. Real implementation requires hardware-specific actuator mapping, bounded commands, interlocks, confidence checks, acknowledgement and safe fallback. Do not bypass hardware safety mechanisms. Critical degradation triggers Safe Pause: disable correction, request штатный laser stop, confirm cessation, retain session and available data, notify operator. Service/replacement and recalibration required before manual restart. Safe Pause is state within Experimental, not mode. Mock service resets functional state for demonstration; real replacement must create a new asset ID, preserve old history, and record service independently.

## 5. Four layers
- Data: registered design/material/laser metadata, simulation summaries, measured/processed signals, asset passport, calibration records, state snapshots, experiment records, control actions. Balanced retention: raw data and full FDTD arrays on demand.
- Integration: simulation interface, laser and photocurrent adapters, timestamp alignment, units validation, storage adapter, command/acknowledgement channel. Physical chain concept: antenna electrodes → TIA → lock-in or DAQ → PC; CEO reference from laser. Exact interfaces TBD.
- Application: optical excitation; dispersive Maxwell/FDTD; plasmonic postprocessing; emission; charge transport and photocurrent; CEP/CEO analysis; calibration and health; hypothetical wear; fast control and safety state machine.
- Presentation: two mode workspaces, shared project/asset selection, visualizations, inspector, notifications and export.

## 6. Data contracts (future backend)
Design: id, version, geometry, material, waveguide, laser settings. Asset: id, design version, created timestamp, baseline calibration, last state, total pulse exposure. State: id, assetId, timestamp, relative sensitivity, phase offset, uncertainty, calibrationId, provenance. Experiment: id, assetId, start/end, targets, tolerances, model version, summaries and raw file references. ControlEvent: timestamp, measured/target values, command, reason, acknowledgement, result. SimulationRun: designId, configuration, solver version, outputs, validation status. Every result carries units and provenance (mock/simulated/measured/estimated). Keep raw and processed data separate, preserve history.

## 7. Implementation roadmap
Current deliverable (stage A): a modular TypeScript application built into the single file phz-twin.html, with a Three.js view, Canvas charts, localStorage, and JSON import and export. No CDN or server. Next refactor into modules: UI, state, renderer, plotting, physics provider, hardware provider, calibration, controller, persistence. Optionally use React/TypeScript/Vite, Three.js and Plotly for real 3D and charts, Python/FastAPI for solver and instrument adapters, SQLite plus HDF5 for large arrays. Preserve offline mock mode and keep hardware integration disabled by default. Add design import, session IDs, explicit connection states, simulation timestamps, full event provenance, independent saved configurations for modes, proper data export and real uncertainty handling.

## 8. Acceptance / test cases
1. Exactly two modes, both display antenna and plot.
2. Alter gap and radius: geometry and field proxy respond. Change wavelength and polarization: resonance/field response changes. Alter CEP: waveform/current marker changes. Wear severity changes geometry and field in Modeling; N changes exposure time only.
3. Experimental connect/calibrate/start; inject CEO/CEP disturbances exceeding tolerance; mock correction recorded, values return toward target. Below tolerance: no correction. Invalid calibration: start blocked.
4. Inject loss: measured current deviates from model; calibration updates reference sensitivity and records history. Above maintenance threshold warning; above critical threshold Safe Pause and no corrections. Service/recalibrate/restart manually.
5. Switch assets: each passport persists separately. Export JSON. Reload and recover state where browser localStorage is allowed.
6. Never present synthetic plots as measured or validated FDTD. No geometry deformation in Experimental. No real laser commands.
7. Future scientific validation: mesh/time convergence, dispersive material fit, reference waveform, CEP phase ambiguity, known phase reference, independent experiments, residual uncertainty, actuator response and safety verification.

## 9. Explicit limitations
This prototype uses heuristic field maps, spectral curves and response functions. No FDTD, actual plasmon solver, tunnelling solver, physical wear law, real phase recovery, hardware integration or validated control algorithm. Layout is a 2D top-view approximation; no real 3D mesh. Numerical thresholds are user-adjustable demo values, not engineering recommendations. This file is based on the agreed conversation, not a new extraction of the attached research articles.
