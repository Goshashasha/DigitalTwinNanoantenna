PHz Digital Twin — local prototype
1. Extract ZIP into a folder.
2. Double-click index.html in Chrome, Edge or Firefox.
3. Modeling: change gap, wavelength, CEP, wear scenario; select visualization and plot.
4. Experimental: Connect / calibrate → Start → inject CEP/CEO drift or sensitivity loss. Wait for the next one-second mock control cycle. Critical loss triggers simulated Safe Pause. Service / replace then Start resumes mock operation.
5. Export JSON from the inspector. Browser localStorage is used if available; file:// persistence can vary by browser. No network or physical hardware used.
All numerical results are illustrative. Pulse count does not predict wear. SPEC.md is a roadmap for Codex.
