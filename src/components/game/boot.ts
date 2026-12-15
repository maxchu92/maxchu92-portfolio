/*
 * Hand-over between the boot terminal (shown while /game loads) and the 3D scene: the scene says when it is
 * ready, and the intro (the drop from the sky) waits until the terminal lets go.
 */
export const boot = {
  /** the 3D scene has been created */
  ready: false,
  /** the terminal is still on screen: hold the intro */
  hold: true,
};
