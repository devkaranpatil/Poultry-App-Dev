const probe = { path: '' };

/** Called by LocationProbe on every route change. */
export const setCurrentPath = (path: string) => {
  probe.path = path;
};

/** The path the router is on now. */
export const currentPath = () => probe.path;
