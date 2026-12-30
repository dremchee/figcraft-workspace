//! Narrow read-only worker entry points. No DOM, egui, or general command dispatcher exposed to JS.
use figcraft_collab_net::NetLink;
use figcraft_doc::NodeKind;
use figcraft_engine::{
    Session,
    live::{Access, Status},
};
use figcraft_render::{Options, Retained, View, Work, to_rgba8, to_srgb};
use serde_json::json;
use std::sync::Arc;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct Viewer {
    session: Session,
    local: bool,
    retained: Retained,
    updated_pixels: u32,
}

#[wasm_bindgen]
impl Viewer {
    #[wasm_bindgen(constructor)]
    pub fn new(link: &str) -> Result<Viewer, JsError> {
        let mut session = Session::new();
        session
            .live
            .install(Box::new(NetLink::new(Arc::new(|| {}))));
        session
            .execute("collab.join", &json!({"link":link}))
            .map_err(|_| JsError::new("Unable to join"))?;
        Ok(Self {
            retained: Retained::default(),
            updated_pixels: 0,
            session,
            local: false,
        })
    }

    /// The benchmark can also read a local file, without publishing it or sending it to the API.
    pub fn archive(bytes: &[u8], page: &str) -> Result<Viewer, JsError> {
        let (doc, _) = figcraft_engine::cmd::file::load_bytes(bytes, "Local.figcraft")
            .map_err(|_| JsError::new("Cannot read document"))?;
        let mut session = Session::with_document(doc);
        if !page.is_empty() {
            let ds = session
                .ds_mut()
                .map_err(|_| JsError::new("Missing document"))?;
            let id = ds
                .doc
                .pages
                .iter()
                .copied()
                .find(|id| ds.doc.node(*id).is_some_and(|n| n.name == page))
                .ok_or_else(|| JsError::new("Page not found"))?;
            ds.open_page(id);
        }
        Ok(Self {
            retained: Retained::default(),
            updated_pixels: 0,
            session,
            local: true,
        })
    }

    /// -1 while joining. Once connected only return a revision for a read-only session.
    pub fn poll(&mut self) -> Result<f64, JsError> {
        if !self.local {
            self.session.live_poll();
            let live = self.session.live();
            match live.status {
                Status::Connecting => return Ok(-1.),
                Status::Live
                    if live
                        .info
                        .as_ref()
                        .is_some_and(|info| info.access == Access::View) =>
                {
                    ()
                }
                _ => return Err(JsError::new("View session closed")),
            }
        }
        let ds = self
            .session
            .ds()
            .map_err(|_| JsError::new("Missing document"))?;
        Ok(ds.revision as f64)
    }

    pub fn select_page(&mut self, index: usize) -> Result<(), JsError> {
        let ds = self
            .session
            .ds_mut()
            .map_err(|_| JsError::new("Missing document"))?;
        let page = ds
            .doc
            .pages
            .get(index)
            .copied()
            .ok_or_else(|| JsError::new("Missing page"))?;
        ds.open_page(page);
        Ok(())
    }

    pub fn fit(&mut self, width: f64, height: f64) -> Result<String, JsError> {
        let ds = self
            .session
            .ds_mut()
            .map_err(|_| JsError::new("Missing document"))?;
        ds.view.vw = width;
        ds.view.vh = height;
        ds.zoom_to_fit();
        Ok(json!({
            "cx":ds.view.cx, "cy":ds.view.cy, "zoom":ds.view.zoom,
            "nodes":ds.doc.node_count(), "pages":ds.doc.pages.len(),
            "names":ds.doc.pages.iter().map(|p|ds.doc.node(*p).map(|n|&n.name)).collect::<Vec<_>>(),
            "active":ds.doc.pages.iter().position(|p|*p==ds.page),
            "page":ds.doc.node(ds.page).map(|p| &p.name)
        })
        .to_string())
    }

    #[wasm_bindgen(getter)]
    pub fn updated_pixels(&self) -> u32 {
        self.updated_pixels
    }

    /// Match figcraft_render::backdrop_reach for separately rasterized regions.
    pub fn tile_margin(&self, scale: f64) -> Result<u32, JsError> {
        let ds = self
            .session
            .ds()
            .map_err(|_| JsError::new("Missing document"))?;
        let radius = ds.doc.max_backdrop_radius();
        Ok(if radius > 0. {
            (radius * 1.5 * scale + 3.).ceil() as u32
        } else {
            0
        })
    }

    pub fn draw(
        &mut self,
        cx: f64,
        cy: f64,
        scale: f64,
        width: u32,
        height: u32,
    ) -> Result<Vec<u8>, JsError> {
        if ![cx, cy, scale].iter().all(|n| n.is_finite())
            || scale <= 0.
            || width < 2
            || height < 2
            || width > 4096
            || height > 4096
            || width * height > 8_388_608
        {
            return Err(JsError::new("Invalid viewport"));
        }
        let ds = self
            .session
            .ds()
            .map_err(|_| JsError::new("Missing document"))?;
        let view = View {
            origin: (
                cx - width as f64 / (2. * scale),
                cy - height as f64 / (2. * scale),
            ),
            scale,
            // Retained snaps the origin outwards and adds one pixel on both axes.
            width: width - 1,
            height: height - 1,
        };
        let background = ds.doc.node(ds.page).and_then(|n| match &n.kind {
            NodeKind::Page { background, .. } => Some(*background),
            _ => None,
        });
        let options = Options {
            background,
            lod: true,
            ..Default::default()
        };
        let (_, image, work) = self
            .retained
            .render(&ds.doc, ds.page, &view, &options)
            .ok_or_else(|| JsError::new("Could not render view"))?;
        self.updated_pixels = match work {
            Work::Full => width * height,
            Work::Partial { pixels } => pixels as u32,
            Work::Reused => 0,
        };
        // The retained image must stay in the original colour space.
        if !ds.doc.color_profile.is_srgb() {
            let mut display = image.clone();
            to_srgb(&mut display, ds.doc.color_profile);
            return Ok(to_rgba8(&display));
        }
        if background.is_some_and(|bg| bg.a == 1.) {
            return Ok(image.data().to_vec());
        }
        Ok(to_rgba8(image))
    }
}

#[cfg(feature = "thumbnails")]
mod thumbnails;
