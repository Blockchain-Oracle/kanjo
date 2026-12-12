/**
 * The board's S02 screens in their android variant (status bar, app bar and tab bar as the platform
 * draws them): the spec the native app is compared against.
 */
import web from "./board-s02.mjs";

export default {
  ...web,
  shots: web.shots.map((shot) => ({
    ...shot,
    path: (args) => shot.path(args).replace("p=web", "p=android"),
  })),
};
