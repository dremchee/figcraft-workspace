"""Adapt only FigCraft's browser timers and secure-context check, in the build cache."""
from pathlib import Path

root = Path(__file__).resolve().parents[1] / '.local/viewer/figcraft-0.21.0/crates/collab-net/src'
scope = 'js_sys::global().dyn_into::<web_sys::WorkerGlobalScope>().ok()'
for filename in ('web.rs', 'web_images.rs'):
    path = root / filename
    text = path.read_text()
    if scope in text:
        continue
    assert text.count('web_sys::window()') == 2, 'Check FigCraft transport on upgrade'
    if filename == 'web.rs':
        text = text.replace('web_sys::window().and_then(|w| w.location().protocol().ok())', scope + '.map(|w| w.location().protocol())')
    else:
        # Keep the no-persistent-image-cache fallback for a view-only session.
        text = text.replace('if let Some(w) = web_sys::window()', 'if let Some(w) = ' + scope)
    path.write_text(text.replace('let Some(w) = web_sys::window() else', 'let Some(w) = ' + scope + ' else'))
