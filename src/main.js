// @ts-check
/**
 * @file App bootstrap + hash router.
 *
 * Routes:
 *   #/         → home (default)
 *   #/settings → settings page
 */
import { renderHome } from './ui/home.js';
import { renderSettings } from './ui/settings.js';

async function boot() {
  const appRoot = /** @type {HTMLElement | null} */ (
    document.getElementById('app')
  );
  if (!appRoot) throw new Error('Missing #app root');
  /** @type {HTMLElement} */
  const shell = appRoot;

  shell.innerHTML = `
    <header class="app-header">
      <h1>The Goblin Killer</h1>
      <p class="tagline">Sitting still is the rep.</p>
      <nav class="app-nav" aria-label="Primary">
        <a href="#/" data-route="">Home</a>
        <a href="#/settings" data-route="#/settings">Settings</a>
      </nav>
    </header>
    <main id="route-root"></main>
  `;

  const routeRoot = /** @type {HTMLElement | null} */ (
    shell.querySelector('#route-root')
  );
  if (!routeRoot) throw new Error('Missing #route-root');
  /** @type {HTMLElement} */
  const main = routeRoot;

  async function route() {
    const hash = window.location.hash;
    setActiveNav(shell, hash);
    main.innerHTML = '';
    if (hash === '#/settings') {
      await renderSettings(main);
    } else {
      await renderHome(main);
    }
  }

  window.addEventListener('hashchange', () => {
    void route();
  });

  await route();
}

/**
 * @param {HTMLElement} root
 * @param {string} hash
 */
function setActiveNav(root, hash) {
  const links = root.querySelectorAll('.app-nav a');
  for (const link of links) {
    const route = link.getAttribute('data-route') ?? '';
    const isActive =
      (route === '' && (hash === '' || hash === '#/' || hash === '#')) ||
      route === hash;
    link.classList.toggle('active', isActive);
  }
}

boot().catch((err) => {
  console.error('[goblin-killer] boot failed', err);
});
