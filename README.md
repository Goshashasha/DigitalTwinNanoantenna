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

### Using the application

A current version of Chrome, Edge or Firefox. No installation, server, internet connection or account.

1. Extract the project archive.
2. Double-click `phz-twin.html`.
3. On the first visit, follow the introduction or press **Skip**. **Help** opens it again.

The three guided **Missions** (top bar) walk through the tool: *Tune the antenna* (Modeling), *The laser drifts* and *The antenna ages* (Experimental, on a temporary TRAINING antenna that is never saved). A mission step completes when the application reaches the described state. Missions can be restarted, skipped or left, and the design you had before is offered back at the end.

If the browser blocks local storage for a file opened this way, the application says that nothing will be saved and otherwise works.

### Development

Node.js 20.19 or later (22.12 or later on the 22 line).

```bash
npm install
npm run dev          # development server
npm test             # unit tests (Vitest)
npm run build        # type check, build, write phz-twin.html
npx playwright install chromium firefox   # once
npx playwright test  # end-to-end tests against the built file
```

End-to-end tests use Chromium, Firefox, the installed Microsoft Edge and, for the frame-rate check, the installed Google Chrome in a visible window. Build before running them.

### Workspace layout

The interface is a dark desktop layout designed at 1440 × 900, with rectangular panels; below 1000 px the columns stack.

| Area | Function |
|---|---|
| Top bar | Mode switch, Missions, Help, File menu |
| Twin loop | Laser → Antenna → Photocurrent → Twin model → Decision, with the correction link back to the laser. Selecting a step shows its settings |
| Left panel | Settings of the selected step (essential first, the rest under **More settings**), one primary action, and the Test bench in Experimental |
| Centre | 3D antenna view above the charts |
| Right panel | **What this means** (plain sentences and term definitions), key numbers, active mission, event log |
| Footer | "Synthetic data. No hardware connected." |

Every result carries a provenance badge: **Estimated** (formula) or **Mock measured**. Dotted-underlined terms open a short definition.

## 3. Modeling Mode

![Modeling Mode screenshot](docs/modeling-preview.png)

*Figure 1. Modeling Mode with the total field and the spectrum. All displayed quantities are illustrative.*

### 3.1 Configure a virtual design

Select a loop step, then change a number or its slider. Views update immediately; there is no separate solver run. While a typed value is outside the accepted range the last valid value stays in use; leaving the field, or pressing Escape, then restores the value it had before you edited it. In Experimental, targets, tolerances and thresholds apply when the entry is finished (Enter or leaving the field) or the slider is released, so that intermediate digits never act on a running experiment.

| Input | Where | Default | Allowed range / options |
|---|---|---:|---|
| Wavelength | Laser | 1177 nm | 700–1800 nm |
| Pulse duration | Laser | 10 fs | 3–30 fs |
| CEP | Laser | 0° | −180° to 180° |
| Pulse energy | Laser, More settings | 190 pJ | 10–400 pJ |
| Polarization | Laser, More settings | 0° | 0–90° |
| Repetition rate | Laser, More settings | 78 MHz | 1–100 MHz |
| Gap | Antenna | 10 nm | 3–60 nm |
| Length | Antenna | 220 nm | 80–400 nm |
| Metal | Antenna | Au | Au, Ag, Cu, Al |
| Tip radius | Antenna, More settings | 4 nm | 1–25 nm |
| Metal thickness | Antenna, More settings | 20 nm | 5–100 nm |
| Wear | Antenna, Ageing scenario | 0% | 0–100% |
| log10 pulse count | Ageing scenario, More settings | 9 | 0–14 |

Metal selection changes an empirical resonance offset, the work function used for the emission and the displayed colour; no measured optical constants are loaded. The thickness changes the emitting area and the 3D shape. **Reset design** restores the defaults.

The **File** menu exports the design, imports a design file (validated field by field, refused with the reason), and registers the current design as a new antenna for Experimental Mode.

### 3.2 Explore the antenna in 3D

| View | What is shown |
|---|---|
| Shape | Two triangles (20 nm thick by default) with rounded tips on the waveguide, to scale, with gap dimension and scale bar |
| Field: Total, Reference, Induced | A coloured plane at mid-thickness, signed square-root color scale (so that the weak incident pulse shows beside the hotspot), in V/nm |
| Field: Enhancement | The enhancement estimate on a sequential square-root scale (no time dependence) |
| Charges | The sign of the tip charges, with + and −, from the sign of the local field |

Cameras: **Perspective**, **Top** (orthographic, for reading dimensions) and **Gap**. Orbit and zoom with the mouse or touch, or focus the view and use the arrow keys and + / −; double-click resets. The time line runs from −15 to +15 fs and is shared with the cursor of the Pulse chart. The moving dots illustrate the emission rate; they are not trajectories. Without WebGL the view explains that it is unavailable and the rest keeps working.

The field is an analytic estimate (a Gaussian hotspot over a travelling wave), not a numerical solution of Maxwell's equations. The light travels in the waveguide at a right angle to the antenna axis, with the field along the axis; this orientation remains to be confirmed with the physics team.

### 3.3 Charts and comparison

- **Pulse:** incident and local field in V/nm; below, on the same time axis, forward emission and emission in the reverse direction (drawn downward) in µA.
- **CEP response:** the net current against the carrier-envelope phase, with the selected phase marked, beside a **Literature check** with the values of Yang et al. [2].
- **Spectrum:** the enhancement proxy against wavelength, with the laser spectrum (Gaussian transform limit) shaded.
- **Ageing:** the CEP-sensitive current against hypothetical wear, with the selected point.
- **Design map:** enhancement or CEP-sensitive current over gap × wavelength; click, or use the arrows then Enter, to choose a design. The current map has half the resolution, is computed in the background and uses a logarithmic colour scale from 1 aA.

Currents span many decades. They are written with their unit (aA to µA), and "below 1 aA" stands for anything smaller.

Values can be read by pointing at a chart or focusing it and using the arrow keys. **Compare** pins the current design: charts show it as a faint dotted line and the key numbers show the difference.

The signed reverse emission curve denotes direction, not a negative emission probability.

![Resonance curves](docs/resonance.png)

*Figure 2. Curves reproduced from the proxy equations for Au, 220 nm length, 10 nm initial gap, 4 nm initial radius, 1177 nm excitation, and zero polarization angle. Wear shifts the illustrative resonance and reduces its amplitude. Not measured spectra.*

### 3.4 Study hypothetical wear and pulse exposure

Pin the unworn design, then set wear to 40% or 80%. The tips become rounder, the effective gap grows, and the field enhancement proxy changes. The resonance may move closer to or farther from the laser wavelength; real wear does not necessarily affect every optical property monotonically.

![Wear response](docs/wear-enhancement.png)

*Figure 3. Enhancement proxy versus independently selected wear, with other inputs fixed to the default design.*

The phase signal does **not** follow the enhancement. The net current is a balance between half cycles of opposite sign, so weakening the field can raise it: for the default design it is 94 fA without wear, 186 fA at 20% and 12 fA at 60%. Yang et al. [2] give the same caution. The application shows this as it is.

![CEP-sensitive current against wear](docs/ageing.png)

*Figure 4. Ageing chart of the application for the default design: estimated CEP-sensitive current against hypothetical wear. Not a measurement or a lifetime law.*

The pulse count is entered logarithmically: 9 means one billion pulses. Exposure duration is pulse count divided by repetition rate. **Increasing pulse count does not automatically increase wear.** A calibrated exposure-to-damage relationship is deliberately absent.

## 4. Experimental Mode

![Experimental Mode screenshot](docs/experimental-preview.png)

*Figure 5. Mock connected workspace during a running experiment: registered geometry, predicted and mock measured current, phase dial and event log.*

### 4.1 Set up and start an experiment

1. Choose an antenna (Antenna step). ANT-001 and ANT-002 always exist.
2. Press **Connect antenna**. The record is loaded and calibrated, which takes about one second.
3. Set the targets (Laser step), tolerances and thresholds (Decision step) and calibration interval (Twin model step).
4. Press **Start experiment**. The mock experiment advances once per second while the page is active.
5. Use the **Test bench** to simulate drift or wear: presets computed from the current tolerances, thresholds and health, or exact values under its **More settings**.
6. Press **Stop experiment**. Export the record from the File menu if needed.

One button, at the bottom of the left panel, follows the state: Connect antenna, Calibrating…, Start experiment, Stop experiment, Service antenna.

The two intended hardware data sources are the laser system (pulse parameters and reference information) and the nanoantenna pair (photocurrent through an acquisition circuit). Neither is connected. Optical design settings come from the antenna record; the 3D view shows the registered geometry, labelled **Model, not measured**.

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

These defaults are demonstration settings, not physical safety limits or acceptance criteria. The service threshold is kept below the critical threshold. Targets, tolerances and thresholds belong to the antenna record.

### 4.3 Compare the model and mock measurements

The **Live** chart shows the predicted current (dashed), built from the target phase and frequency and the last calibrated sensitivity, and the mock measured current (solid), built from the injected phase, frequency and sensitivity with a small deterministic perturbation. The difference is shaded and a dial shows the phase deviation against the tolerance. Both curves are currents: a cosine whose amplitude is the estimated CEP-sensitive current of the registered design, scaled by the sensitivity, with a perturbation of 1.5% of that amplitude on the measured one. Both leave out the phase offset of the emission itself, taken as part of the mock phase reference. If the amplitude is below 1 aA the chart says that the pulse is too long to give a measurable phase signal. **History** shows the sensitivity at each calibration and service, with the thresholds and a timeline of events.

![Response comparison](docs/comparison.png)

*Figure 6. Live chart of the application with 100 Hz target CEO, 108 Hz mock CEO, 20° phase offset and 20% sensitivity loss, before correction or recalibration. Mock signals.*

The test bench sets the mock actual values relative to the targets. It does not estimate phase from measured current. When an error exceeds its tolerance, the next running second sets both actual values to their targets and logs the value before, the target, the command and the value after. This is an idealized state transition, not a physical feedback controller with actuator dynamics.

### 4.4 Calibration and functional degradation

Calibration occurs on connection, on **Calibrate now**, after the selected interval, or when sensitivity differs from the reference by more than five percentage points. No correction is sent on the second in which a calibration happens. It assumes an available mock phase reference; it does not identify material or geometry changes from current.

Functional sensitivity is expressed relative to a nominal 100% baseline: 85% corresponds to 15% degradation. An injected loss applies and is saved immediately. In a real system this would require measurements at matched illumination conditions and uncertainty estimates.

### 4.5 Safe Pause and service

When a health check finds degradation at the critical threshold, the experiment stops, correction is disabled, and a simulated laser stop is logged as requested and then confirmed by the mock. The measured curve stops and says why. Safe Pause belongs to the antenna: it survives reconnecting, changing mode or antenna, reloading the page, and a save made from another tab. Raising the threshold does not leave it.

Only **Service antenna** leaves Safe Pause: it restores 100% sensitivity, records a service entry and recalibrates. The experiment then has to be started again by hand. A physical replacement should ultimately receive a new asset identifier; the demonstration reuses the selected one.

## 5. Physical background

### 5.1 Few-cycle optical pulses and CEP

An ultrashort optical pulse has a rapidly oscillating carrier inside a slower envelope. A convenient representation is

$$E(t)=E_0 g(t)\cos(\omega_0t+\phi_{\mathrm{CEP}}),\qquad \omega_0=2\pi c/\lambda.$$

CEP (carrier-envelope phase) specifies the phase of the carrier relative to the envelope. At 1177 nm the optical period is approximately 3.93 fs, so a 10 fs pulse spans about 2.55 optical periods within its intensity FWHM. Changing CEP moves the strongest positive and negative field excursions relative to the envelope. In a highly nonlinear process, this can substantially change the emitted charge even if pulse energy and envelope remain unchanged.

![CEP waveform](docs/cep-waveform.png)

*Figure 7. Analytical Gaussian-envelope waveform used by the application, with different CEP values and the same envelope. This is not a measured laser pulse.*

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

*Figure 8. Pulse chart of the application for the default design: local field and the emission estimated from it with the elementary Fowler–Nordheim law (section 6). It illustrates temporal localization and direction; it is not a quantum-transport calculation.*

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

The following equations document the actual code (`src/physics/proxy.ts`, `src/physics/emission.ts`, `src/adapters/mock.ts`), rather than proposed physics models. The coefficients of the geometry, resonance, enhancement and field map are arbitrary demonstration constants; those of the emission law are physical constants. Length inputs are in nm, time in fs, energy in pJ and angles in degrees unless converted to radians.

### Geometry and resonance proxies

Let `s = wear / 100`, `g0 = gap`, `r0 = radius`, and `L = length`.

```text
g = g0 * (1 + 0.65*s)
r = r0 + 12*s
res = 780 + 1.7*L + 1.8*g + metalOffset + 70*s
metalOffset = {Au: 0, Ag: -110, Cu: 55, Al: -210}
```

The enhancement proxy is:

```text
enh = 1 + 24*sqrt(10/g)*exp(-r/25)*abs(cos(pol))
          / (1 + ((lambda-res)/170)^2) * (1-0.5*s)
```

Here `pol` is converted to radians. The resonance spectrum is constructed as a Lorentzian-like curve centered on `res`, with a fixed 170 nm half-width parameter. The metal offsets and geometric coefficients do not come from fitting experimental data.

### Field and waveform

```text
incidentPeak = 1.4 * sqrt(energy/190 * 10/duration)                 V/nm
wave(t, phi) = exp(-2*ln(2)*t^2/duration^2)
               * cos(2*pi*299.792458/lambda*t + phi)
incident(t)  = incidentPeak * wave(t, CEP)                          V/nm
local(t)     = incidentPeak * enh * wave(t, CEP)                    V/nm
```

The anchor is Yang et al. [2]: 190 pJ and 10 fs give 2.6e11 W/cm², that is 1.4 V/nm. Intensity scales as energy over duration, which assumes that waveguide coupling and mode area equal that reference. All phase arguments are in radians. The Gaussian amplitude envelope corresponds to the intensity FWHM input.

### Emission

Elementary Fowler–Nordheim current density for a field `F` (V/nm) that pulls electrons out of a surface [5]:

```text
J(F) = (A/phi) * (F*1e9)^2 * exp(-B*phi^1.5/F)    A/m^2, for F > 0; 0 otherwise
A = 1.541434e-6 A eV V^-2        B = 6.830890 eV^-1.5 V nm^-1
phi (eV) = {Au: 5.1, Ag: 4.26, Cu: 4.65, Al: 4.28}
```

The work functions are polycrystalline values from H. B. Michaelson, *J. Appl. Phys.* **48**, 4729 (1977). The emitting area is `pi * r * thickness`, with the effective tip radius.

```text
forward(t)  = J(local(t)) * area          shown in µA
reverse(t)  = J(-local(t)) * area         shown in µA
I(phi)      = rep * integral over the pulse of [J(F) - J(-F)] * area dt      pA, F = local field at CEP phi
CEP-sensitive current = first harmonic of I(phi) over 32 phases              pA
total current         = rep * charge of both directions, averaged over phi   pA
share                 = CEP-sensitive current / total current
```

The integral runs over ±1.5 pulse durations in steps of a twentieth of an optical period. The CEP-sensitive current converges with that step; the current at a single phase (CEP response chart) shows a numerical ripple from about 15 fs on, up to about 18% of the amplitude there, where the signal is below 0.1 fA.

Assumptions: quasi-static emission, no image-charge correction, no space charge, every emitted electron collected by the other tip, no transport. Above a local peak field of `phi^2/1.44` V/nm the result carries the note "Beyond the range where this simple law is reliable"; the default design (30 V/nm for gold) is already beyond it. Wear acts on gap, radius and the enhancement proxy; the Ageing chart repeats this calculation for 51 wear values. The default wear is 0.

### Comparison with the literature

With an enhancement of 15, 190 pJ, gold and a 4 nm radius, the formulas above give:

| Duration | CEP-sensitive current | Share of total |
|---|---|---|
| 5 fs | 78.8 pA | 19% |
| 6 fs | 21.2 pA | 7% |
| 10 fs | 0.102 pA | 0.09% |
| 15 fs | 0.0003 pA | below 0.001% |

Yang et al. [2] report at 10 fs a CEP-sensitive current of 1.3 pA per pair, then 0.36 pA after degradation, and a share between 1e-4 and 1e-5. The estimate is therefore **4 to 13 times low in current and about 10 times high in share, or more**. Their device is different (an array of pairs on glass). This is a plausible order of magnitude, **not a validation**. The default design of the application has an enhancement of 21.4 and gives 0.094 pA and 1.1e-4 at 10 fs.

### Field map

On a 161 × 121 grid over 640 × 480 nm centred on the gap, in V/nm, with `g` and `r` the effective gap and tip radius and `E0` the incident peak:

```text
G = exp(-(x/sx)^2 - (y/sy)^2),   sx = g/2 + r,   sy = g/2 + 2r
reference   = E0 * wave(t - y/299.792458, CEP)
induced     = (enh - 1) * E0 * wave(t, CEP) * G
total       = reference + induced
enhancement = 1 + (enh - 1) * G                      (no unit)
```

### Experimental signals and state

`I_cep` is the CEP-sensitive current of the registered design at zero wear.

```text
predicted(t_ms)    = I_cep*referenceSensitivity/100
                     * cos(2*pi*targetCEO*t_ms/1000 + targetCEP)
mockMeasured(t_ms) = I_cep*sensitivity/100
                     * cos(2*pi*actualCEO*t_ms/1000 + actualCEP)
                     + 0.015*I_cep*sin(17*t_ms)
degradation        = 100 - sensitivity
residual           = 100 * RMS(mockMeasured - predicted) / RMS(predicted),  t_ms in 0..40
```

Both signals omit the phase of the first harmonic of the emission, taken as part of the mock phase reference. Sensitivity stays an abstract functional ratio: it is not derived from the emission. Phase errors are wrapped to [−180°, 180°). On a running tick the code checks critical health first, then calibration conditions (requested, interval reached, or sensitivity more than five points from the reference), then control tolerances; a tick that calibrates does not correct. An eligible correction assigns the actual CEO and CEP to their targets. A running tick adds the repetition rate in Hz to the recorded pulses; elapsed time counts ticks, not precise hardware time. A paused or stopped session does not accumulate exposure.

## 7. Architecture and data management

![Four-layer architecture](docs/architecture.png)

*Figure 9. Conceptual four-layer design and mock physical data/control interfaces. These are logical layers inside one local application, not separate deployed services.*

| Layer | Current implementation | Future implementation |
|---|---|---|
| Presentation | HTML/CSS workspace, Three.js view, Canvas charts | Quantitative field views, real data plots |
| Application | TypeScript physics proxies, Fowler–Nordheim emission estimate and state machine | FDTD, corrected emission and transport models, phase estimation, constrained control |
| Integration | Mock adapter producing predicted and measured current | Instrument drivers, data acquisition, synchronization and authenticated control |
| Data | Validated browser localStorage and JSON files | Versioned database, measurement files, numerical field arrays |

The twin runs two loops: the reference response is recomputed when the design or antenna changes and at calibration; a one-second tick applies health checks, calibration and mock correction. This is not real-time hardware control.

### Source code map

| Path | Responsibility |
|---|---|
| `src/main.ts` | Wiring: store, one-second tick, views |
| `src/state.ts` | Application state, saving, mode and antenna changes |
| `src/physics/` | Pure formulas: geometry, resonance, enhancement, waveforms, field map (`proxy.ts`), electron emission (`emission.ts`) |
| `src/twin/` | Experimental state machine (`session.ts`) and test bench presets (`bench.ts`) |
| `src/adapters/mock.ts` | Predicted and mock measured current, residual |
| `src/storage/records.ts` | Records and preferences, validation, design files |
| `src/scene/` | 3D antenna, colour scales, electrons, introduction stops |
| `src/charts/` | Drawing helper, one file per chart, tabs and comparison |
| `src/ui/` | Page frame, twin loop, settings, primary action, test bench, File menu, explanations, log, number formats |
| `src/onboarding/` | Introduction, missions and their panel, glossary |
| `tests/`, `e2e/` | Unit tests and browser tests |

`physics/` and `twin/` import nothing from the interface and receive the clock as a parameter.

### Digital asset passport

Antenna records are stored under the browser key `phz-assets-v2`, one per ID. A record holds `id`, `design`, `sensitivity`, `refSensitivity`, `safePause`, `warned`, `totalPulses`, `corrections`, `controls` (targets, tolerances, thresholds, calibration interval), the calibration and service `history`, and the last 100 `events`. Entries carry a timestamp and the provenance `mock`.

A record is saved on every state change, new event and change of settings, and at least every ten running seconds. Leaving Experimental Mode or switching antenna stops the experiment and saves. A stored Safe Pause is never overwritten except by a service. The TRAINING antenna of the missions is never stored. Records that cannot be read are ignored and the application still starts; a damaged log entry is dropped without losing its record. Records and design files saved before the metal thickness existed load with 20 nm.

The current Modeling design, the open **More settings** blocks and whether the introduction was seen are stored separately under `phz-prefs-v1`. The key of the first prototype, `phz-assets-v1`, is neither read nor removed.

Browser storage is origin-specific and may be cleared or disabled. Export records to keep demonstrations. No raw measurement archive, field array, database server or experiment versioning exists yet.

### Repository layout

```text
phz-twin/
  phz-twin.html        # The built application, opened by double-click
  index.html           # Entry used by the build
  src/  tests/  e2e/   # Sources and tests
  tools/               # Regenerates the reference values of the first prototype
  README.md            # This user and physics guide
  SPEC.md              # Implementation specification and future requirements
  docs/                # Screenshots and explanatory figures
```

## 8. Demonstration and testing

Use these scenarios to demonstrate observable behaviour. They show how the software behaves; they are not a physical validation.

| Scenario | Procedure | Expected result |
|---|---|---|
| Geometry sensitivity | Antenna step: change Gap from 10 to 20 nm | Wider gap in 3D; enhancement and resonance change |
| Polarization | Laser step, More settings: compare 0° and 90° | Enhancement approaches its baseline of 1 |
| Optical phase | Pulse chart: change CEP from 0° to 180° | Carrier sign reverses within the same envelope |
| Wear | Compare 0% and 80% | Gap and tip radius increase; field and spectrum change |
| Short pulse | Laser step: set Duration to 6 fs, open the CEP response | The phase signal grows from femtoamperes to tens of picoamperes |
| Wear on the phase signal | Ageing chart, default design | The current rises before it falls |
| Exposure independence | Raise log10 pulse count from 9 to 12 | Exposure time changes; nothing else does |
| Tolerance | Connect, start, **Small phase drift** | No correction |
| Automatic control | **Frequency drift** while running | Correction on the next second, logged with before, target, command and after |
| Maintenance | **Slight wear** | Service warning; calibration records the reduced sensitivity |
| Critical health | **Severe wear** | Safe Pause; the button reads **Service antenna** |
| Pause persistence | Reload, or change antenna and come back | Still in Safe Pause |
| Recovery | **Service antenna**, then **Start experiment** | Sensitivity restored and recalibrated; restart is manual |
| Wrong import | File, Import design, with an invalid file | Refused with the faulty field; design unchanged |
| Persistence | Stop, export the record, reload | Record recovered if storage is permitted |

Automated checks cover the geometry formulas against recorded values of the first prototype, the emission against separately computed values, every state transition, storage validation, the views and the missions (`npm test`, `npx playwright test`).

For the future physical implementation, validation should include mesh/time-step convergence, measured optical constants, comparison to independent optical and electrical experiments, noise and phase-ambiguity characterization, reference-based calibration, controller stability, lost-connection handling, hardware interlocks and safe shutdown confirmation.

## 9. Limitations and development roadmap

The application demonstrates a two-mode workflow, not an experimentally validated digital twin. In particular:

- There is no optical propagation solver, Maxwell solver, plasmon eigenmode calculation or transport simulation. The 3D field is an analytic estimate drawn on a plane.
- Emission is a quasi-static elementary Fowler–Nordheim estimate: no image charge, no space charge, full collection, one work function per metal, waveguide coupling and mode area assumed equal to Yang et al. [2]. At the default design it is already beyond the range where this simple law is reliable. Currents in V/nm and pA inherit the heuristic enhancement: they are estimates, not predictions of a device.
- Material selection is a resonance-offset proxy and a work function, not a model of material degradation or temperature-dependent dispersion.
- No pulse-count-to-damage law, thermal model or remaining-useful-life estimate is implemented.
- Phase and health are independently injected variables; the real inverse problem is unresolved. A single current observable can confound phase, sensitivity and excitation changes.
- Automatic correction is idealized and assumes perfect actuation. Actual control must use verified reference signals, valid calibration, bounded control authority and hardware safety interlocks. The application is not suitable for connection to a real laser.
- Safe Pause stops the mock tick; it does not confirm that physical emission ceased. A real system needs independent safety mechanisms and fail-safe behaviour even if the application or connection fails.
- Long pulses give a phase signal far below anything measurable (about 1e-9 pA at 30 fs); the Experimental mock still shows it, with a message.
- The CEP response curve ripples numerically from about 15 fs on (section 6).
- The 3D frame rate has been measured on a discrete graphics card, not on integrated graphics.

Suggested development order: replace the proxy field with a validated electromagnetic solver; compare the emission with measurements and add its corrections; design an instrument adapter and synchronized phase estimator; validate functional health estimation independently; implement a bounded hardware control loop and interlocks; move persistence to a versioned storage backend. Keep the two user modes and the established rectangular scientific workspace.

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
