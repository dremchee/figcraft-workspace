//! Server-only, read-only snapshot renderer. Use the same decoder as FigCraft Server 0.21.
use figcraft_collab::{Journal, Limits, Server};
use figcraft_doc::{Document, NodeId, geom::Rect};
use figcraft_render::{Options, View, encode_png, render_view};
use wasm_bindgen::prelude::*;

#[allow(dead_code)]
#[path = "../../.local/viewer/figcraft-0.21.0/apps/figcraft-server/src/disk.rs"]
mod disk;

fn journal(bytes: &[u8]) -> Result<disk::LogRead, JsError> {
    let log = disk::read_log(bytes).map_err(|_| JsError::new("Invalid journal"))?;
    if log.damaged.is_some() {
        return Err(JsError::new("Incomplete journal"));
    }
    Ok(log)
}

#[wasm_bindgen]
pub fn journal_revision(bytes: &[u8]) -> Result<u64, JsError> {
    Ok(journal(bytes)?
        .entries
        .into_iter()
        .rev()
        .find_map(|entry| match entry {
            Journal::Accepted(edit) => Some(edit.seq),
            _ => None,
        })
        .unwrap_or(0))
}

#[wasm_bindgen]
pub fn thumbnail(snapshot: &[u8], log: &[u8], expected: u64) -> Result<Vec<u8>, JsError> {
    let (generation, state) =
        disk::decode_snapshot(snapshot).map_err(|_| JsError::new("Invalid snapshot"))?;
    let log = journal(log)?;
    if generation != log.generation {
        return Err(JsError::new("Snapshot changed"));
    }
    let mut server = Server::restore(state, "", Limits::default())
        .map_err(|_| JsError::new("Cannot restore document"))?;
    for entry in log.entries {
        server
            .replay(entry)
            .map_err(|_| JsError::new("Cannot replay journal"))?;
    }
    if server.seq() != expected {
        return Err(JsError::new("Document changed"));
    }
    render_card(server.document())
}

fn valid(b: &Rect) -> bool {
    [b.x0, b.y0, b.x1, b.y1, b.width(), b.height()]
        .into_iter()
        .all(f64::is_finite)
        && b.width() > 0.0
        && b.height() > 0.0
}

fn frame(doc: &Document, id: NodeId) -> Option<(NodeId, NodeId, Rect)> {
    let visible = |id| doc.node(id).is_some_and(|n| n.visible && n.opacity > 0.0);
    if !visible(id) || !doc.ancestors(id).into_iter().all(visible) {
        return None;
    }
    let page = doc.page_of(id).filter(|p| doc.pages.contains(p))?;
    Some((page, id, doc.world_bounds(id).filter(valid)?))
}

fn cover(doc: &Document) -> Option<(NodeId, NodeId, Rect)> {
    // Match FigCraft 0.21's cover tokens. A pasted copy has a different GUID.
    let chosen = doc.ids().find_map(|id| {
        let n = doc.node(id)?;
        let tag = n.plugin_data.get("figcraft.thumbnail")?;
        let marked = u128::from_str_radix(tag, 16) == Ok(n.guid.0)
            || (tag == "true" && n.kind.is_frame_like());
        if !marked || !figcraft_engine::cmd::file::can_be_cover(doc, id) {
            return None;
        }
        frame(doc, id)
    });
    // FigCraft sorts top-level frames, including those in sections, in reading order.
    chosen.or_else(|| {
        doc.pages.iter().find_map(|&page| {
            doc.top_frames(page)
                .into_iter()
                .find_map(|id| frame(doc, id))
        })
    })
}

fn render_card(doc: &Document) -> Result<Vec<u8>, JsError> {
    // Twice the desktop card size. Crop in world space so even very tall frames
    // require only one bounded render and no neighbouring artboards can show.
    let (page, solo, b) = if let Some((page, id, bounds)) = cover(doc) {
        (page, Some(id), bounds)
    } else {
        let Some((page, bounds)) = doc.pages.iter().find_map(|&page| {
            doc.page_content_bounds(page)
                .filter(valid)
                .map(|b| (page, b))
        }) else {
            return Ok(Vec::new());
        };
        (page, None, bounds)
    };
    let (width, height) = (752, 428);
    let sx = f64::from(width) / b.width();
    let sy = f64::from(height) / b.height();
    // Keep compact screens intact. For long mobile or web pages show the header
    // at card width; drawings without an artboard get a small canvas margin.
    let ratio = b.width() / b.height();
    let scale = if solo.is_none() {
        sx.min(sy) * 0.88
    } else if (0.8..1.55).contains(&ratio) {
        sy
    } else {
        sx.max(sy)
    }
    .min(8.0);
    let dx = (b.width() - f64::from(width) / scale) / 2.0;
    let dy = ((b.height() - f64::from(height) / scale) / 2.0).min(0.0);
    let view = View {
        origin: (b.x0 + dx, b.y0 + dy),
        scale,
        width,
        height,
    };
    let opts = Options {
        solo,
        ..Default::default()
    };
    let mut pix = render_view(doc, page, &view, &opts)
        .ok_or_else(|| JsError::new("Cannot render thumbnail"))?;
    if solo.is_some() && dx < 0.0 {
        extend_background(&mut pix, (-dx * scale).round() as usize);
    }
    figcraft_render::to_srgb(&mut pix, doc.color_profile);
    encode_png(&pix).map_err(|_| JsError::new("Cannot encode thumbnail"))
}

// Continue a solid screen background into the side margins. Never stretch content
// or copy image edges when there is no consistent background on both sides.
fn extend_background(pix: &mut figcraft_render::Pixmap, inset: usize) {
    let width = pix.width() as usize;
    if inset == 0 || inset + 2 >= width / 2 {
        return;
    }
    let left = inset + 1;
    let right = width - left - 1;
    let rows = pix.pixels().chunks_exact(width);
    let background = pix.pixels()[left];
    let needed = rows.len() * 3 / 4;
    if rows
        .filter(|row| row[left] == background && row[right] == background)
        .count()
        < needed
    {
        return;
    }
    for row in pix.pixels_mut().chunks_exact_mut(width) {
        row[..inset].fill(background);
        row[width - inset..].fill(background);
    }
}
