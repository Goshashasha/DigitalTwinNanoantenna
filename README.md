# PHz Digital Twin

**A local, interactive research-workspace prototype for a waveguide-integrated bow-tie nanoantenna pair**

Digital Twin Technologies · Petahertz electronics · Strong-field nano-optics

> **Research demonstrator, not a validated simulator or instrument controller.** All field maps, material-dependent response curves, experimental signals, calibration results and control actions in this version are synthetic or heuristic. No actual laser or measurement instrument is connected. The application must not be used to operate a real laser or make physical maintenance decisions.

## Contents

1. [Purpose and scope](#1-purpose-and-scope)
2. [Getting started](#2-getting-started)
3. [Modeling Mode](#3-modeling-mode)
4. [Experimental Mode](#4-experimental-mode)
5. [Physical background](#5-physical-background)
6. [How the prototype computes its outputs](#6-how-the-prototype-computes-its-outputs)
7. [Architecture and data management](#7-architecture-and-data-management)
8. [Demonstration and testing](#8-demonstration-and-testing)
9. [Limitations and development roadmap](#9-limitations-and-development-roadmap)
10. [Scientific references](#10-scientific-references)

## 1. Purpose and scope

The overall research concept concerns an optical delivery and monitoring system for a future petahertz integrated circuit. A few-cycle laser pulse propagates through an optical waveguide toward an electronic processing region. A plasmonic nanoantenna sensor converts the optical waveform into a phase-sensitive electrical response. The selected feature of this project is **one pair of bow-tie nanoantennas**, rather than the complete processor or an antenna array.

The prototype supports exactly two user modes:

| Modeling Mode | Experimental Mode |
|---|---|
| No physical asset required | Represents connection to a physical asset; currently mocked |
| Design geometry and choose a metal | Select an asset and load its recorded state |
| Explore pulse-dependent field and emission behavior | Compare predicted and mock measured photocurrent |
| Explore hypothetical physical wear | Monitor functional sensitivity and recommend service |
| Save a virtual design | Demonstrate automatic CEP/CEO correction and Safe Pause |

Calibration, monitoring, diagnostics, and control are internal functions of Experimental Mode, not additional user modes. The aim is to demonstrate the interface and operational logic before integrating a numerical physics solver and actual instrumentation.

## 2. Getting started

### Requirements

A modern desktop browser (Chromium, Firefox, Edge or equivalent). No Node.js, Python, external JavaScript library, internet connection or account is required for ordinary operation.

1. Extract the project archive.
2. Open `index.html` in your browser.
3. Use the mode selector in the top bar.

If browser restrictions interfere with local storage when opening the file directly, optionally serve the folder locally. With Python installed, run the following command from the project folder:

```bash
python -m http.server 8000 --bind 127.0.0.1
```

Then visit `http://127.0.0.1:8000/`. The server is optional and is not a computational backend.

### Workspace layout

The interface uses an Adobe-inspired dark desktop layout: rectangular panels, compact controls, a central canvas, a lower chart, an inspector, and an event log. Blue denotes active controls; amber and red communicate warning and critical conditions. Scientific field gradients are used for visualization, not decoration.

| Area | Function |
|---|---|
| Top bar | Switch between the two modes |
| Left panel | Design parameters or experiment controls |
| Central viewport | Geometry and illustrative field/charge maps |
| Plot selector | Photocurrent, Waveform, Emission, Spectrum, Degradation |
| Right inspector | Current model properties or asset/control status |
| Event log | Calibration, corrections, warnings and session events |

## 3. Modeling Mode

![Modeling Mode screenshot](docs/modeling-preview.png)

*Figure 1. Screenshot of the existing offline prototype. All displayed quantities are illustrative.*

### 3.1 Configure a virtual design

Change any numerical input or its associated slider. The geometry, field proxy, inspector and active chart are redrawn immediately; there is no separate numerical solver run.

| Input | Default | Allowed range / options |
|---|---:|---|
| Nanogap | 10 nm | 3–60 nm |
| Antenna length | 220 nm | 80–400 nm |
| Tip radius | 4 nm | 1–25 nm |
| Metal | Au | Au, Ag, Cu, Al |
| Wavelength | 1177 nm | 700–1800 nm |
| Pulse duration | 10 fs | 3–30 fs |
| Pulse energy | 190 pJ | 10–400 pJ |
| CEP | 0° | −180° to 180° |
| Polarization | 0° | 0–90° |
| Repetition rate | 78 MHz | 1–100 MHz |
| log10 pulse count | 9 | 0–14 |
| Wear scenario | 40% | 0–100% |
| Time slice | 0 fs | −15 to +15 fs |

Metal selection changes only an empirical resonance offset; no measured optical constants or work functions are currently loaded. The default 40% wear is an arbitrary demonstration scenario, not an initial physical condition. Set it to zero for an unworn baseline.

### 3.2 Explore the antenna viewport

| View | What is rendered |
|---|---|
| Geometry | Top-view schematic of the two opposing metallic tips and waveguide |
| Reference field | Decorative traveling field bands without antennas |
| Total field | Reference bands and localized hotspot illustration |
| Induced field | Localized hotspot without the reference bands |
| Plasmons | Alternating positive and negative charge markers at the tips |
| Enhancement | Hotspot based on the enhancement proxy without temporal oscillation |

These are canvas drawings, not spatial samples of a numerical electric field. The reference and induced drawings are not a computed complex-field subtraction. The hotspot opacity saturates for large proxy values; its appearance is not a calibrated color scale. Move the time-slice slider to examine different phases of the illustrative interaction.

### 3.3 Explore the charts

- **Photocurrent:** a cosine CEP-response proxy with a point marking the selected phase.
- **Waveform:** incident few-cycle waveform and scaled local-field proxy.
- **Emission:** signed directional sixth-power response to the local waveform.
- **Spectrum:** a Lorentzian-like enhancement curve with a geometry/material-dependent resonance.
- **Degradation:** a hypothetical linear sensitivity curve and the selected wear point.

The signed reverse emission curve denotes direction, not a negative emission probability.

![Resonance curves](docs/resonance.png)

*Figure 2. Curves reproduced from the actual JavaScript proxy equations for Au, 220 nm length, 10 nm initial gap, 4 nm initial radius, 1177 nm excitation, and zero polarization angle. Wear shifts the illustrative resonance and reduces its amplitude. Not measured spectra.*

### 3.4 Study hypothetical wear and pulse exposure

Set wear to 0%, record the response, and increase it to 40% or 80%. The schematic tips become rounder, the effective gap grows, and the field enhancement proxy changes. The resonance may move closer to or farther from the laser wavelength; real wear does not necessarily affect every optical property monotonically.

![Wear response](docs/wear-enhancement.png)

*Figure 3. Enhancement proxy versus independently selected wear, with other inputs fixed to the default design.*

The pulse count is entered logarithmically: 9 means one billion pulses. Exposure duration is calculated as pulse count divided by repetition rate. **Increasing pulse count does not automatically increase wear.** A calibrated exposure-to-damage relationship is deliberately absent. The intended future model would link cumulative exposure, material response and geometric changes; this prototype allows the user to select hypothetical outcomes independently.

Use **Save design JSON** to export design parameters, wear scenario and pulse count. **Reset design** restores the defaults. JSON import is not implemented.

## 4. Experimental Mode

![Experimental Mode screenshot](docs/experimental-preview.png)

*Figure 4. Screenshot of the mock connected workspace. The antenna viewport and response chart are simultaneously visible.*

### 4.1 Set up and start an experiment

1. Choose ANT-001 or ANT-002 from the asset selector.
2. Click **Connect / calibrate** to load the stored state and perform mock calibration.
3. Set target CEP and CEO, tolerances, service threshold, critical threshold and calibration interval.
4. Click **Start**. The mock experiment advances once per second while the browser is active.
5. Use the disturbance controls to simulate phase error, frequency error or sensitivity loss.
6. Click **Stop** to stop updates and save the asset state. Export the asset JSON if needed.

The two intended hardware data sources are the laser system (pulse parameters and reference information) and the nanoantenna pair (photocurrent through an acquisition circuit). Neither source is actually connected in this release. Experimental optical design settings come from a saved asset design or the current design when no saved asset exists; there is no independent live laser-parameter input stream.

### 4.2 Target settings

| Control | Default | Meaning |
|---|---:|---|
| Target CEP | 0° | Reference phase offset |
| Target CEO | 100 Hz | Reference phase-slip frequency |
| CEP tolerance | 5° | Maximum accepted wrapped phase error |
| CEO tolerance | 1 Hz | Maximum accepted frequency error |
| Service threshold | 15% | Functional loss at which service is recommended |
| Critical threshold | 30% | Functional loss triggering Safe Pause |
| Calibration interval | 20 s | Simulated periodic calibration |

These defaults are demonstration settings, not physical safety limits or experimentally established acceptance criteria. The controls enforce service threshold below critical threshold.

### 4.3 Compare the model and mock measurements

The predicted response uses target phase/frequency and the last calibrated sensitivity. The mock measured response uses the injected phase/frequency and effective sensitivity, with a small deterministic perturbation. Both curves are normalized, not calibrated current in amperes.

![Response comparison](docs/comparison.png)

*Figure 5. Reproduction of the implemented signal equations for an example with 100 Hz target CEO, 108 Hz mock CEO, 20° phase offset and 20% sensitivity loss, before correction or recalibration.*

The **CEP disturbance** and **CEO disturbance** sliders directly set mock actual values relative to the targets. They do not estimate phase from measured current. When an error exceeds its tolerance and calibration is valid, the next running tick sets both actual values to their targets and logs the correction. This is an idealized state transition, not a physical feedback controller with actuator dynamics.

The disturbance sliders may retain their last positions after correction: they represent injection inputs, while the metrics display current simulated state. To inject the same error again, change the slider away and back.

### 4.4 Calibration and functional degradation

Calibration occurs on connection, on manual request, after the selected time interval, or when sensitivity differs from the reference by more than five percentage points. The latter is the implemented trigger, not a general residual-based diagnostic. Calibration temporarily stops the running flag, incorporates pending sensitivity loss, updates the reference response and records a history entry. It assumes an available mock phase reference; it does not identify material or geometry changes from current.

Functional sensitivity is expressed relative to a nominal 100% baseline. A sensitivity of 85% corresponds to 15% functional degradation. In the real system, this interpretation would require measurements at matched illumination conditions and uncertainty estimates. The current code simply uses a synthetic health variable.

### 4.5 Safe Pause and service

When degradation reaches the critical threshold, the next health check stops the experiment, invalidates calibration and logs a simulated emission stop. The mock measured photocurrent trace is removed in Safe Pause. No hardware stop command is sent. There is also no continuing background measurement acquisition in this version, although the planned Safe Pause architecture preserves the session and can retain available diagnostic data.

Click **Service / replace** to simulate restoring the device to 100% sensitivity. This records a service event and recalibrates the asset. Click **Start** again to resume. A physical replacement should ultimately receive a new asset identifier; the current demonstration reuses the selected identifier.

## 5. Physical background

### 5.1 Few-cycle optical pulses and CEP

An ultrashort optical pulse has a rapidly oscillating carrier inside a slower envelope. A convenient representation is

$$E(t)=E_0 g(t)\cos(\omega_0t+\phi_{\mathrm{CEP}}),\qquad \omega_0=2\pi c/\lambda.$$

CEP (carrier-envelope phase) specifies the phase of the carrier relative to the envelope. At 1177 nm the optical period is approximately 3.93 fs, so a 10 fs pulse spans about 2.55 optical periods within its intensity FWHM. Changing CEP moves the strongest positive and negative field excursions relative to the envelope. In a highly nonlinear process, this can substantially change the emitted charge even if pulse energy and envelope remain unchanged.

![CEP waveform](docs/cep-waveform.png)

*Figure 6. Analytical Gaussian-envelope waveform used by the application, with different CEP values and the same envelope. This is not a measured laser pulse.*

### 5.2 CEO and pulse trains

The carrier-envelope offset frequency (CEO) characterizes the pulse-to-pulse phase slip of a frequency comb:

$$f_n=n f_{\mathrm{rep}}+f_{\mathrm{CEO}},\qquad \Delta\phi_{\mathrm{CEP}}=2\pi f_{\mathrm{CEO}}/f_{\mathrm{rep}}\pmod{2\pi}.$$

The sign of the phase slip depends on the convention used. At 78 MHz repetition rate and 100 Hz CEO, the phase-slip cycle is approximately 10 ms. CEO is not the optical carrier frequency, the repetition rate, or the maximum processor clock frequency. A CEO of 100 Hz implies a changing CEP across the pulse train: a phase-control system must compare against a synchronized phase trajectory or reference offset, not demand an invariant absolute CEP for every pulse while simultaneously imposing a nonzero CEO.

### 5.3 Localized surface plasmons and field enhancement

Conduction electrons in a metallic nanostructure respond collectively to an oscillating optical field. The boundary of a finite particle creates a restoring field, enabling localized surface plasmon resonances. At sharp tips and in a narrow gap between two coupled particles, induced charges can produce strong localized electric fields. The optical response depends on geometry, surrounding dielectric, metal dispersion, losses, polarization and frequency [3, 4].

A simple dispersive material description is the Drude model (with the exp(−iωt) convention):

$$\varepsilon_r(\omega)=\varepsilon_\infty-\frac{\omega_p^2}{\omega^2+i\gamma\omega}.$$

Real metals often require measured optical constants or a Drude–Lorentz model with interband contributions. The local total field includes both excitation and material-induced response. In a future simulation, define a reference field by a consistent calculation without the metallic structure and obtain the induced field from complex or time-domain subtraction, before taking magnitudes. Do not add a second plasmon enhancement factor to an already self-consistent total field.

Field enhancement may be reported as an amplitude ratio |E_local|/|E_ref| or an intensity-like squared ratio; these are not interchangeable. The prototype uses an amplitude-like heuristic and provides no validated spatial distribution.

### 5.4 Electromagnetic modeling with FDTD

Finite-difference time-domain (FDTD) solves Maxwell's curl equations on a spatial grid, stepping electric and magnetic fields forward in time. In nonmagnetic dispersive media the relevant equations include

$$\nabla\times\mathbf E=-\partial_t\mathbf B,\qquad \nabla\times\mathbf H=\mathbf J_{\rm free}+\partial_t\mathbf D.$$

A realistic calculation requires waveguide geometry and materials, dispersive metal response, an optical-mode source, absorbing boundaries, a sufficiently fine mesh near the nanogap and rounded tips, a stable time step, convergence testing and field monitors. The resulting near field can be used to estimate surface charge and feed an emission model.

FDTD is the proposed future solver, **not implemented here**. The principal experimental inspiration, Yang et al. [2], reports finite-element electromagnetic calculations using COMSOL, rather than FDTD. Its free-space-focused illumination of an array is not the same as the proposed single-pair waveguide geometry.

### 5.5 Optical-field-driven electron emission and transport

A strong optical electric field can distort the electronic potential barrier at a metal surface, enabling electrons to tunnel through it. In a quasi-static field-emission approximation, a schematic Fowler–Nordheim-like dependence is

$$J(F)\propto F^2\exp[-B\Phi^{3/2}/F],\qquad F>0,$$

where F is the magnitude of the barrier-lowering normal field, Φ is work function, and B is a constant in consistent units. Real emission requires barrier corrections, material parameters and consideration of whether the optical interaction is in the tunneling regime. Multiphoton or nonadiabatic effects can invalidate a simple static approximation [1, 3, 5].

Because emission depends strongly on field strength, a few strong half cycles may dominate charge transfer. Electrons emitted from one tip need not all reach the opposite electrode; collection efficiency, transit time, gap field and geometry affect net charge. The sign of conventional current depends on the electrode convention and electron direction.

![Directional emission](docs/emission.png)

*Figure 7. Implemented sixth-power proxy, evaluated at zero hypothetical wear. It illustrates temporal localization and direction, not a Fowler–Nordheim or quantum-transport calculation.*

### 5.6 From charge transfer to phase-sensitive photocurrent

For a net transferred charge Q per pulse, identical repeated pulses yield an average current I = f_rep Q. If CEP varies from pulse to pulse, Q also varies, and the low-frequency response contains CEP-sensitive modulation. A simplified first harmonic can be written

$$I(\phi)\approx I_{\rm DC}+A\cos(\phi+\theta).$$

A reference-sensitive measurement can use a transimpedance amplifier to convert current to voltage, followed by a lock-in amplifier to obtain amplitude and phase at the CEO reference frequency. This was the measurement approach in Yang et al. [2]. The electrical readout need not directly sample the optical carrier at hundreds of terahertz.

The mapping is not uniquely invertible from a single scalar cosine measurement over a complete 360° phase range. A phase reference, quadrature measurement or another calibrated observable is necessary. Sensitivity loss and changes in incident optical intensity can also produce similar changes in current. The prototype bypasses this inverse problem by exposing mock phase and sensitivity variables directly.

### 5.7 Nanoantenna degradation

Intense optical excitation can change the material or geometry of a metallic nanostructure, altering its optical resonance, local field and electron-emission efficiency. The exact mechanisms and exposure dependence require characterization; a decrease in current alone does not uniquely identify physical damage.

Yang et al. [2] observed a CEP-sensitive current decrease from approximately 14 pA to 4 pA in one array measurement, corresponding to estimated per-pair contributions of about 1.3 pA and 0.36 pA. They also reported a separate before/after SEM comparison in which the mean gap increased from 50.5 ± 3.2 nm to 62.2 ± 11.9 nm. These are literature results for their devices, not predictions or acceptance thresholds for this project.

Our distinction is therefore:

- Modeling Mode: hypothetical geometric wear and an effective response change; the eventual design may also model changes in physical material properties.
- Experimental Mode: functional sensitivity loss, with the original geometry retained because actual geometric change cannot be reconstructed reliably from the available signals alone.

## 6. How the prototype computes its outputs

The following equations document the actual code, rather than proposed physics models. Numerical coefficients are arbitrary demonstration constants. Length inputs are in nm, time in fs, energy in pJ and angles in degrees unless converted to radians.

### Geometry and resonance proxies

Let `s = wear / 100`, `g0 = gap`, `r0 = radius`, and `L = length`.

```text
g = g0 * (1 + 0.65*s)
r = r0 + 12*s
res = 780 + 1.7*L + 1.8*g + metalOffset + 70*s
metalOffset = {Au: 0, Ag: -110, Cu: 55, Al: -210}
```

The enhancement and excitation amplitude proxies are:

```text
enh = 1 + 24*sqrt(10/g)*exp(-r/25)*abs(cos(pol))
          / (1 + ((lambda-res)/170)^2) * (1-0.5*s)
amp = sqrt(energy/190 * 10/duration)
a = amp*enh/25
```

Here `pol` is converted to radians. The amplitude scaling assumes unchanged coupling and effective mode area; it is dimensionless, not an absolute electric field. The resonance spectrum is constructed as a Lorentzian-like curve centered on `res`, with a fixed 170 nm half-width parameter. The metal offsets and geometric coefficients do not come from fitting experimental data.

### Waveform and response

```text
wave(t, phi) = exp(-2*ln(2)*t^2/duration^2)
               * cos(2*pi*299.792458/lambda*t + phi)
local(t) = a*wave(t, CEP)
forward(t) = max(local(t), 0)^6
reverse(t) = -max(-local(t), 0)^6
modelCEP(phi) = a*cos(phi)
```

All phase arguments in these expressions are in radians. The Gaussian amplitude envelope corresponds to the intensity FWHM input. The CEP-response proxy is an independent cosine, not the integral of the emission proxy. There is no electron trajectory or charge-collection solver. The Modeling Mode sensitivity chart uses `100*(1-0.65*s)`, another independent illustrative relationship.

### Experimental signals and state

```text
predicted(t_ms) = a*referenceSensitivity/100
                  * cos(2*pi*targetCEO*t_ms/1000 + targetCEP)
mockMeasured(t_ms) = a*effectiveSensitivity/100
                     * cos(2*pi*actualCEO*t_ms/1000 + actualCEP)
                     + 0.015*sin(17*t_ms)
effectiveSensitivity = clamp(health - pendingLoss, 0, 100)
degradation = 100 - effectiveSensitivity
```

Phase errors are wrapped to [−180°, 180°). On a running tick the code checks critical health first, then calibration conditions, then control tolerances. An eligible correction directly assigns the actual CEO and CEP to their targets. Pulse exposure is incremented by the repetition rate in Hz each running tick; elapsed time counts ticks, not precise hardware time. A paused or stopped session does not accumulate exposure.

## 7. Architecture and data management

![Four-layer architecture](docs/architecture.png)

*Figure 8. Conceptual four-layer design and mock physical data/control interfaces. These are logical layers within the single-file prototype, not separate deployed services.*

| Layer | Current implementation | Future implementation |
|---|---|---|
| Presentation | HTML/CSS workspace and Canvas charts | Scientific 3D/field viewer, real data plots |
| Application | JavaScript physics proxies and state transitions | FDTD, emission and transport models, phase estimation, constrained control |
| Integration | In-memory simulated values and update functions | Instrument drivers, data acquisition, synchronization and authenticated control |
| Data | Browser localStorage and JSON export | Versioned database, measurement files, numerical field arrays |

Experimental Mode is intended to contain a slow physics loop and a fast measurement/control loop. The current code approximates this by caching a heuristic model snapshot (`slow`) during loading and calibration, and executing `tick()` every second. This is not multithreaded computation or real-time hardware control. The viewport uses the cached geometry/enhancement proxy but some waveform parameters and its phase come from current UI state; it is not an immutable numerical field snapshot.

### Source code map

| Function | Responsibility |
|---|---|
| `renderControls()` | Build mode-specific inputs and attach handlers |
| `physics()` | Compute geometry, resonance and enhancement proxies |
| `wave()` | Gaussian few-cycle waveform |
| `fieldDraw()` | Canvas geometry, field and charge illustrations |
| `chart()` | Plot the selected response |
| `load()`, `save()`, `persist()` | Asset state and browser storage |
| `calibrate()` | Update mock sensitivity reference and record history |
| `checkHealth()` | Maintenance warnings and Safe Pause |
| `tick()` | Periodic exposure, calibration and mock correction |
| `switchMode()` | Change workspace; stop/save an active experiment |
| `download()` | Export a JSON file |

### Digital asset passport

Each asset ID maps to a record in the browser key `phz-assets-v1`. Fields include `health`, `refHealth`, `refPhase`, `totalPulses`, `history`, `events`, and `design`. The history stores timestamped mock calibration/service entries and sensitivity values. The event list is capped at 100 entries. Save operations occur on calibration, correction, service, stop, asset switch, export and page unload; not every running tick is persisted. The design record contains the original gap, length, radius, material and optical parameters.

Known persistence limitations: the code saves event arrays but does not restore the visible event log on asset load; the correction counter is a runtime variable, not a per-asset persisted field; tolerance settings are not included in the passport. Browser localStorage is origin-specific and may be cleared or disabled. Exports are recommended for preserving important demonstrations. No raw measurement archives, real FDTD arrays, database server or complete experiment-versioning subsystem exist yet.

### Repository layout

```text
phz-twin/
  index.html           # Entire runnable application
  README.md            # This user and physics guide
  SPEC.md              # Implementation specification and future requirements
  docs/                # Screenshots and generated explanatory figures
```

## 8. Demonstration and testing

Use these scenarios to demonstrate observable behavior. They are reproducible manual checks, not a claim of physical validation or a new automated browser test run.

| Scenario | Procedure | Expected result |
|---|---|---|
| Geometry sensitivity | Set wear to zero; change gap from 10 to 20 nm | Wider schematic gap; enhancement and resonance values change |
| Polarization | Compare 0° and 90° | Enhancement term approaches its baseline at 90° |
| Optical phase | Select Waveform, change CEP from 0° to 180° | Carrier sign reverses within the same envelope |
| Wear | Compare 0% and 80% | Gap and tip radius increase; field and spectrum proxies change |
| Exposure independence | Increase log10 pulse count from 9 to 12 | Exposure duration changes; wear stays fixed |
| Automatic control | Connect, start, inject +8 Hz CEO drift with 1 Hz tolerance | Error resets on the next eligible tick; correction logged |
| Maintenance | With default limits, inject 20% loss | Service status; calibration records reduced sensitivity |
| Critical health | Inject 35% loss on a healthy asset while running | Safe Pause and blocked start until service |
| Recovery | Click Service / replace, then Start | Mock health restored, calibration renewed |
| Persistence | Stop, export JSON and reload from the same origin | Saved health/design/history available if storage permitted |

For the future physical implementation, validation should include mesh/time-step convergence, measured optical constants, comparison to independent optical and electrical experiments, noise and phase-ambiguity characterization, reference-based calibration, controller stability, lost-connection handling, hardware interlocks and safe shutdown confirmation.

## 9. Limitations and development roadmap

The prototype demonstrates a two-mode workflow, not an experimentally validated digital twin. In particular:

- There is no real optical propagation solver, Maxwell solver, 3D mesh, plasmon eigenmode calculation, quantitative tunneling model or transport simulation.
- Material selection is a resonance-offset proxy, not a model of material degradation or temperature-dependent dispersion.
- No pulse-count-to-damage law, thermal model or remaining-useful-life estimate is implemented.
- Phase and health are independently injected variables; the real inverse problem is unresolved. A single current observable can confound phase, sensitivity and excitation changes.
- Automatic correction is idealized and assumes perfect actuation. Actual control must use verified reference signals, valid calibration, bounded control authority and hardware safety interlocks. The prototype is not suitable for connection to a real laser.
- Safe Pause stops the mock tick; it does not confirm that physical emission ceased. A real system needs independent safety mechanisms and fail-safe behavior even if the application or connection fails.
- The interface uses 2D Canvas drawings and normalized charts, not quantitative 3D field maps or measured currents in pA.

Suggested development order: replace the proxy with a validated electromagnetic solver; introduce emission/transport and a calibrated CEP response; design an instrument adapter and synchronized phase estimator; validate functional health estimation independently; implement a bounded hardware control loop and interlocks; move persistence to a versioned storage backend. Keep the two user modes and the established rectangular scientific workspace.

## 10. Scientific references

The following references establish the physical motivation. They do not validate the JavaScript coefficients or the proposed waveguide design. Figures in this README are original application screenshots, original diagrams or plots regenerated from the code; no published figure is reproduced.

1. T. Rybka et al., **Sub-cycle optical phase control of nanotunnelling in the single-electron regime**, *Nature Photonics* (2016). [DOI: 10.1038/nphoton.2016.174](https://doi.org/10.1038/nphoton.2016.174). Demonstrates phase-controlled charge transfer across an 8 nm nanoantenna gap using 6 fs pulses.
2. Y. Yang et al., **Light phase detection with on-chip petahertz electronic networks**, *Nature Communications* 11, 3407 (2020). [DOI: 10.1038/s41467-020-17250-0](https://doi.org/10.1038/s41467-020-17250-0). Primary experimental motivation for CEP-sensitive photocurrent, bow-tie networks, readout and degradation.
3. P. Dombi et al., **Strong-field nano-optics**, *Reviews of Modern Physics* 92 (2020). Review of nanoscale strong-field interaction, electron dynamics and optical near fields.
4. T. A. Vartanyan, **Fundamentals of the Physics of Metallic Nanostructures** (English translation of the Russian title), ITMO University, 2013. Lecture notes on metal dispersion, localized plasmons, geometry and optical response.
5. R. G. Forbes, **Field Electron Emission Theory (October 2016), v2**. [arXiv:1801.0825](https://arxiv.org/abs/1801.0825). Tutorial foundation for field-emission theory.
6. J. Schoetz et al., **Perspective on Petahertz Electronics and Attosecond Nanoscopy**, *ACS Photonics* 6, 3057–3069 (2019). Broader context for ultrafast electronics and attosecond nanophysics.

---

**Project status:** conceptual engineering design with a runnable offline demonstration. No real experimental results are generated by the application.
