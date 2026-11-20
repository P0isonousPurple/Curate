// All The Tweaks sets the Curate window icon and title during client setup. Since the early
// loading window moved from Drippy to Simple Custom Early Loading (config/fml.toml
// earlyWindowProvider), Windows ignores that update: the title bar shows no icon and the
// taskbar keeps the grass block and "Minecraft: NeoForge Loading...". An icon set later is
// picked up, so once the title screen is open we set ATT's icon again (fresh icon handles
// make Windows redraw the title bar), then hide and re-show the window once so the taskbar
// button is rebuilt with the current icon and title.

let CuraGLFW = Java.loadClass('org.lwjgl.glfw.GLFW')
let CuraATTIcons = Java.loadClass('com.thevortex.allthetweaks.proxy.MyCons')
let curaWindowRefreshed = false

ClientEvents.tick(event => {
  if (curaWindowRefreshed) return
  // wait until the resource-loading overlay is gone (game is on the title screen)
  if (Client.overlay != null || Client.screen == null) return
  curaWindowRefreshed = true

  try {
    if (CuraGLFW.glfwGetPlatform() != CuraGLFW.GLFW_PLATFORM_WIN32) return
    if (Client.window.isFullscreen()) return
    CuraATTIcons.setWindowIcon()
    let handle = Client.window.window
    let focused = CuraGLFW.glfwGetWindowAttrib(handle, CuraGLFW.GLFW_FOCUSED) == 1
    CuraGLFW.glfwHideWindow(handle)
    CuraGLFW.glfwShowWindow(handle)
    if (focused) CuraGLFW.glfwFocusWindow(handle)
  } catch (e) {
    console.warn(`[window refresh] failed: ${e}`)
  }
})
