// Invisible Cap captcha, solved when the form is submitted (Cap's "programmatic mode"). `new Cap()` attaches one
// hidden <cap-widget> to <html>, outside React, so page changes never unmount it (a visible widget resets itself
// when removed). Each submit attempt solves a fresh token: tokens are single-use, and the server may have spent the
// last one on a submit that then failed.
//
// Requires the cap-widget module to be loaded (it defines window.Cap).
export function createCaptcha({ endpoint }) {
  const cap = new window.Cap({ apiEndpoint: endpoint });
  return {
    async token() {
      if (cap.token) cap.reset();
      let result;
      try {
        result = await cap.solve();
      } catch (e) {
        throw new Error(`Could not verify that you're human (${e?.message ?? e}).`, { cause: e });
      }
      if (!result?.token) throw new Error("Could not verify that you're human.");
      return result.token;
    },
    destroy: () => cap.widget.remove(),
  };
}
