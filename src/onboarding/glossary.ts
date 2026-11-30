// The 18 terms of the interface. Sources are paths under Articles/, checked against the article text.
export interface Term { id: string; term: string; meaning: string; why: string; source?: string }

const YANG = 'Petaherts electronics/6 Light phase detection with on-chip petahertz electronic networks.pdf'
const DOMBI = 'Petaherts electronics/7 Strong-field nano-optics.pdf'
const FORBES = 'Petaherts electronics/1 feild electron emission theory.pdf'
const FDTD = 'FDTD feild modeling/LFW_FDTD04_article.pdf'

const term = (id: string, name: string, meaning: string, why: string, source?: string): Term => ({ id, term: name, meaning, why, source })

export const GLOSSARY: Term[] = [
  term('nanoantenna', 'nanoantenna', 'A metal structure far smaller than the wavelength that concentrates the field of light.',
    'It is the object of this twin: it turns the optical waveform into a current.', YANG),
  term('bow-tie', 'bow-tie', 'Two metal triangles facing each other tip to tip, like a bow tie.',
    'One triangle emits electrons that the other collects across the gap.', YANG),
  term('gap', 'gap', 'The nanometre-scale distance between the two tips.',
    'The field is concentrated there and the electrons cross it, so the gap strongly changes the response.', YANG),
  term('plasmon', 'plasmon', 'A collective oscillation of the free electrons of a metal driven by light.',
    'In a small particle it is localized and produces the strong field at the tips.', DOMBI),
  term('field-enhancement', 'field enhancement', 'The ratio of the field near the tip to the field of the incoming light.',
    'A higher ratio means a stronger local field and more emitted electrons.', YANG),
  term('resonance', 'resonance', 'The wavelength at which the antenna responds most strongly.',
    'It depends on geometry and metal, and it is chosen with respect to the laser spectrum.', YANG),
  term('few-cycle-pulse', 'few-cycle pulse', 'A light pulse so short that it contains only a few oscillations of the field.',
    'Only then does the phase of the carrier change the strongest half cycle, and with it the current.', YANG),
  term('cep', 'CEP', 'Carrier-envelope phase: the position of the oscillating field under the envelope of the pulse.',
    'It sets the shape of the waveform, and so the amplitude and direction of the current.', YANG),
  term('ceo', 'CEO', 'Carrier-envelope offset frequency: the rate at which the CEP changes along a train of pulses.',
    'The laser keeps it at a set value, here 100 Hz, and the current is read at that frequency.', YANG),
  term('polarization', 'polarization', 'The direction in which the electric field of the light oscillates.',
    'The field along the axis of the bow-tie drives the current between the two triangles.', YANG),
  term('photocurrent', 'photocurrent', 'The current made by electrons that the light pulls out of the metal.',
    'It follows the optical waveform, so it is the only signal measured from the antenna.', YANG),
  term('calibration', 'calibration', 'Recording the response of the antenna under known conditions, as the reference to compare with.',
    'The current gives the phase only up to a constant offset, and the antenna changes with time.', YANG),
  term('sensitivity', 'sensitivity', 'How much signal the antenna gives compared with its reference state, in percent.',
    'Intense light can reshape an antenna and change its signal; here sensitivity is a simulated number.', YANG),
  term('safe-pause', 'Safe Pause', 'The protective state in which the laser is asked to stop and no correction is sent.',
    'It starts when degradation reaches the critical threshold, and only a service ends it.'),
  term('digital-model', 'digital model', 'A computed description of an object with no data coming from a physical one.',
    'Modeling mode is a digital model: nothing is measured and nothing is controlled.'),
  term('digital-twin', 'digital twin', 'A model linked to one physical object, updated by its measurements and used to decide how to act on it.',
    'In Experimental mode the loop is closed, here with mock hardware.'),
  term('fdtd', 'FDTD', 'Finite-difference time-domain: solving the Maxwell equations step by step in time on a grid.',
    'The field around the antenna is computed with it here, in 2D and unvalidated; a quick estimate is shown until it is ready and for gaps under 5 nm.', FDTD),
  term('fowler-nordheim', 'Fowler-Nordheim', 'A law for the current of electrons that tunnel out of a metal under a strong electric field.',
    'The twin integrates it over the local field of the pulse to estimate the current, without image-charge or space-charge corrections.', FORBES),
]

const patterns = GLOSSARY.map((t) => ({ term: t, pattern: new RegExp(`(?<![\\w-])${t.term}s?(?![\\w-])`, 'i') }))

/** Splits a text at the first occurrence of each term. */
export function withTerms(text: string): (string | { term: Term; text: string })[] {
  const found = patterns
    .flatMap(({ term, pattern }) => { const m = pattern.exec(text); return m ? [{ term, text: m[0], at: m.index }] : [] })
    .sort((a, b) => a.at - b.at || b.text.length - a.text.length)
  const parts: (string | { term: Term; text: string })[] = []
  let end = 0
  for (const { term, text: word, at } of found) {
    if (at < end) continue
    if (at > end) parts.push(text.slice(end, at))
    parts.push({ term, text: word })
    end = at + word.length
  }
  if (end < text.length) parts.push(text.slice(end))
  return parts
}
