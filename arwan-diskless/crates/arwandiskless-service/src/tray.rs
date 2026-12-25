// Copyright (c) 2025 Arwan Sihombing. All rights reserved.

//! System tray icon & context menu for `arwandiskless-server.exe` GUI mode.
//! Closing the main window minimizes to the tray instead of terminating the app.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TrayAction {
    OpenDashboard,
    StartService,
    StopService,
    RestartService,
    Exit,
}

/// Generates the 32x32 RGBA Arwan Diskless shield icon (zero external asset loading at runtime).
pub fn build_app_icon_rgba() -> (Vec<u8>, u32, u32) {
    let size: u32 = 32;
    let mut rgba = Vec::with_capacity((size * size * 4) as usize);
    for y in 0..size {
        let ny = (y as f32 + 0.5) / size as f32;
        for x in 0..size {
            let nx = (x as f32 + 0.5) / size as f32;
            let dx = ((nx - 0.5).abs() - 0.34).max(0.0);
            let dy = ((ny - 0.5).abs() - 0.34).max(0.0);
            let dist = (dx * dx + dy * dy).sqrt();
            if dist > 0.13 {
                rgba.extend_from_slice(&[0, 0, 0, 0]);
                continue;
            }
            let mut r = (12.0 + ny * 18.0) as u8;
            let mut g = (28.0 + ny * 38.0) as u8;
            let mut b = (58.0 + ny * 62.0) as u8;
            let a = if dist > 0.115 {
                (((0.13 - dist) / 0.015).clamp(0.0, 1.0) * 255.0) as u8
            } else {
                255
            };
            if dist > 0.098 && dist <= 0.115 {
                r = 34;
                g = 211;
                b = 238;
            }
            let in_left = (0.24..=0.74).contains(&ny) && (nx - (0.5 - (ny - 0.24) * 0.44)).abs() < 0.07;
            let in_right = (0.24..=0.74).contains(&ny) && (nx - (0.5 + (ny - 0.24) * 0.44)).abs() < 0.07;
            let in_bar = (0.51..=0.60).contains(&ny) && (0.35..=0.65).contains(&nx);
            let in_base = (0.76..=0.82).contains(&ny) && (0.28..=0.72).contains(&nx);
            if in_left || in_right || in_bar {
                r = 240;
                g = 249;
                b = 255;
            } else if in_base {
                r = 34;
                g = 211;
                b = 238;
            }
            rgba.extend_from_slice(&[r, g, b, a]);
        }
    }
    (rgba, size, size)
}

#[cfg(windows)]
pub struct ServerTray {
    _tray: tray_icon::TrayIcon,
    id_open: tray_icon::menu::MenuId,
    id_start: tray_icon::menu::MenuId,
    id_stop: tray_icon::menu::MenuId,
    id_restart: tray_icon::menu::MenuId,
    id_exit: tray_icon::menu::MenuId,
}

#[cfg(windows)]
impl ServerTray {
    pub fn try_new() -> Option<Self> {
        use tray_icon::menu::{Menu, MenuItem, PredefinedMenuItem};
        use tray_icon::{Icon, TrayIconBuilder};

        let menu = Menu::new();
        let open_item = MenuItem::new("Open Dashboard", true, None);
        let start_item = MenuItem::new("Start Service", true, None);
        let stop_item = MenuItem::new("Stop Service", true, None);
        let restart_item = MenuItem::new("Restart Service", true, None);
        let exit_item = MenuItem::new("Exit", true, None);

        let _ = menu.append(&open_item);
        let _ = menu.append(&PredefinedMenuItem::separator());
        let _ = menu.append(&start_item);
        let _ = menu.append(&stop_item);
        let _ = menu.append(&restart_item);
        let _ = menu.append(&PredefinedMenuItem::separator());
        let _ = menu.append(&exit_item);

        let (rgba, w, h) = build_app_icon_rgba();
        let icon = Icon::from_rgba(rgba, w, h).ok()?;
        let tray = TrayIconBuilder::new()
            .with_menu(Box::new(menu))
            .with_tooltip("Arwan Diskless Server")
            .with_icon(icon)
            .build()
            .ok()?;

        Some(Self {
            _tray: tray,
            id_open: open_item.id().clone(),
            id_start: start_item.id().clone(),
            id_stop: stop_item.id().clone(),
            id_restart: restart_item.id().clone(),
            id_exit: exit_item.id().clone(),
        })
    }

    pub fn poll_action(&self) -> Option<TrayAction> {
        use tray_icon::menu::MenuEvent;
        use tray_icon::{MouseButton, MouseButtonState, TrayIconEvent};

        if let Ok(ev) = MenuEvent::receiver().try_recv() {
            if ev.id == self.id_open {
                return Some(TrayAction::OpenDashboard);
            } else if ev.id == self.id_start {
                return Some(TrayAction::StartService);
            } else if ev.id == self.id_stop {
                return Some(TrayAction::StopService);
            } else if ev.id == self.id_restart {
                return Some(TrayAction::RestartService);
            } else if ev.id == self.id_exit {
                return Some(TrayAction::Exit);
            }
        }
        if let Ok(TrayIconEvent::Click {
            button: MouseButton::Left,
            button_state: MouseButtonState::Up,
            ..
        }) = TrayIconEvent::receiver().try_recv()
        {
            return Some(TrayAction::OpenDashboard);
        }
        None
    }
}

#[cfg(not(windows))]
pub struct ServerTray;

#[cfg(not(windows))]
impl ServerTray {
    pub fn try_new() -> Option<Self> {
        None
    }

    pub fn poll_action(&self) -> Option<TrayAction> {
        None
    }
}
