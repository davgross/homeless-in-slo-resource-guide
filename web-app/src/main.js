import './style.css';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { enhanceLinks } from './linkEnhancer.js';
import { parseMarkdown, extractDirectoryEntries } from './markdownParser.js';
import { initFeedback } from './feedback.js';
import { initShareButton, createSectionShareButton, showNotification } from './shareButton.js';
import { initFontSizeControl } from './fontSizeControl.js';
import { initInstallPrompt } from './installPrompt.js';
import { getStrings, getCurrentLanguage } from './strings.js';
import { initI18n } from './i18nInit.js';
import { openModal, closeModal } from './modal.js';
import { scrollBehavior } from './motion.js';
import { initLanguageSwitcher } from './languageSwitcher.js';

// Import markdown files directly as raw text (English and Spanish)
import resourcesMarkdownEn from '../../Resource guide.md?raw';
import directoryMarkdownEn from '../../Directory.md?raw';
import aboutMarkdownEn from '../../About.md?raw';
import resourcesMarkdownEs from '../../Resource guide_es.md?raw';
import directoryMarkdownEs from '../../Directory_es.md?raw';
import aboutMarkdownEs from '../../About_es.md?raw';

// Select the correct markdown files based on current language
const currentLang = getCurrentLanguage();
const resourcesMarkdown = currentLang === 'es' ? resourcesMarkdownEs : resourcesMarkdownEn;
const directoryMarkdown = currentLang === 'es' ? directoryMarkdownEs : directoryMarkdownEn;
const aboutMarkdown = currentLang === 'es' ? aboutMarkdownEs : aboutMarkdownEn;

// UI Strings
const strings = getStrings();

// Helper function for copying to clipboard
function copyToClipboard(text, successMessage) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text)
      .then(() => {
        showNotification(successMessage || strings.share.notifications.linkCopied, text);
      })
      .catch(() => {
        showNotification(strings.share.notifications.copyFailedShort, null);
      });
  } else {
    showNotification(strings.share.notifications.copyFailedShort, null);
  }
}

// App State
const state = {
  currentSection: 'resources',
  scrollPositions: {},
  resourcesContent: '',
  directoryContent: '',
  aboutContent: '',
  directoryEntries: new Map(),
  searchIndex: [],
  currentDirectoryEntry: null
};

// Make state accessible globally for feedback system
window.appState = state;

// Initialize the app
async function init() {
  // Initialize i18n first (sets all text content based on selected language)
  initI18n();

  // Critical setup needed for initial render
  setupNavigation();
  setupSearch();
  setupDirectoryOverlay();

  // Initialize scroll padding adjustment (visual layout)
  updateScrollPadding();
  window.addEventListener('resize', updateScrollPadding);

  // Load and apply font size preference early (but defer button setup)
  loadFontSizePreference();

  // Load Resources content first (critical path for most users)
  await loadResourcesContent();

  // Restore previous state if exists
  restoreState();

  // Show initial section - THIS IS THE KEY MOMENT
  showSection(state.currentSection);

  // Load remaining content in background (Directory and About)
  // This happens after Resources is displayed
  requestAnimationFrame(() => {
    loadRemainingContent();
  });

  // Defer non-critical initialization until after initial render
  requestAnimationFrame(() => {
    setTimeout(deferNonCriticalInit, 0);
  });
}

/**
 * Load font size preference without initializing the full control UI
 * This ensures correct font size on initial render
 */
function loadFontSizePreference() {
  try {
    const savedIndex = localStorage.getItem('fontSizeIndex');
    if (savedIndex !== null) {
      const index = parseInt(savedIndex, 10);
      const FONT_SIZES = [80, 90, 100, 110, 120, 130, 140, 150];
      if (index >= 0 && index < FONT_SIZES.length) {
        const percentage = FONT_SIZES[index];
        document.documentElement.style.setProperty('--font-size-scale', `${percentage}%`);
      }
    }
  } catch (e) {
    // Ignore errors - will use default
  }
}

/**
 * Initialize non-critical features after content is displayed
 */
function deferNonCriticalInit() {
  // Initialize language switcher
  initLanguageSwitcher();

  // Initialize feedback system
  initFeedback();

  // Initialize share button
  initShareButton();

  // Initialize TOC navigation button
  initTOCButton();

  // Initialize font size control (full UI)
  initFontSizeControl();

  // Initialize install prompt
  initInstallPrompt();

  // Update last modified date
  updateLastModifiedDate();

  // Final scroll padding adjustment
  setTimeout(updateScrollPadding, 100);

  // Tables: decide which need a keyboard-reachable scroll box
  updateTableScrollAffordance();
  window.addEventListener('resize', updateTableScrollAffordance);
  document.addEventListener('vivaslo:textsizechange', updateTableScrollAffordance);
}

// Setup navigation between sections
function setupNavigation() {
  const navButtons = document.querySelectorAll('.nav-btn');

  navButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const section = btn.dataset.section;
      navigateToSection(section);
    });
  });

  // Setup logo click to navigate to home (resources)
  const headerLogo = document.querySelector('.header-logo');
  if (headerLogo) {
    headerLogo.addEventListener('click', (e) => {
      e.preventDefault();
      navigateToSection('resources');
    });
  }

  // Handle browser back/forward
  window.addEventListener('popstate', (e) => {
    if (e.state && e.state.section) {
      showSection(e.state.section, false);
    }
  });
}

// Update scroll padding to account for dynamic header height
function updateScrollPadding() {
  const header = document.querySelector('.app-header');
  if (header) {
    const headerHeight = header.getBoundingClientRect().height;
    // Add a small buffer (16px) for better spacing
    const scrollPadding = headerHeight + 16;
    document.documentElement.style.scrollPaddingTop = `${scrollPadding}px`;
  }
}

// Initialize TOC navigation button
function initTOCButton() {
  const tocBtn = document.getElementById('toc-btn');
  if (!tocBtn) return;

  // Dynamically position button based on header height
  function updateTOCButtonPosition() {
    const header = document.querySelector('.app-header');
    if (header) {
      const headerHeight = header.getBoundingClientRect().height;
      // Position button 35px below the header (extra space for up arrow indicator)
      tocBtn.style.top = `${headerHeight + 35}px`;
    }
  }

  // Update button state based on TOC position relative to viewport
  function updateTOCButtonState() {
    const tocWrapper = document.querySelector('.toc-section-wrapper');
    if (!tocWrapper) return;

    const tocRect = tocWrapper.getBoundingClientRect();
    const viewportHeight = window.innerHeight;

    // Check if TOC is above or below viewport
    const isAbove = tocRect.bottom <= 0;
    const isBelow = tocRect.top >= viewportHeight;

    // Check if any part of TOC is in viewport
    const isInView = !isAbove && !isBelow;

    // Update classes
    tocBtn.classList.toggle('toc-in-view', isInView);
    tocBtn.classList.toggle('toc-above', isAbove);
    tocBtn.classList.toggle('toc-below', isBelow);

    // Update aria-label for better accessibility
    if (isInView) {
      tocBtn.setAttribute('aria-label', strings.toc.button.ariaLabelInView);
    } else if (isAbove) {
      tocBtn.setAttribute('aria-label', strings.toc.button.ariaLabelAbove);
    } else if (isBelow) {
      tocBtn.setAttribute('aria-label', strings.toc.button.ariaLabelBelow);
    } else {
      tocBtn.setAttribute('aria-label', strings.toc.button.ariaLabel);
    }
  }

  // Click handler - scroll to Index
  tocBtn.addEventListener('click', () => {
    // Find the TOC heading in the resources section
    const tocHeading = document.querySelector('#resources-section a[id="table-of-contents"]');
    if (tocHeading) {
      jumpToAnchor(tocHeading);
    }
  });

  // Show/hide button based on current section
  function updateTOCButtonVisibility() {
    if (state.currentSection === 'resources') {
      tocBtn.classList.add('visible');
      updateTOCButtonState();
    } else {
      tocBtn.classList.remove('visible');
    }
  }

  // Update position on initialization
  updateTOCButtonPosition();

  // Update position on window resize (handles search bar wrapping)
  window.addEventListener('resize', updateTOCButtonPosition);

  // Update button state on scroll
  window.addEventListener('scroll', () => {
    if (state.currentSection === 'resources') {
      updateTOCButtonState();
    }
  });

  // Also update position after a short delay to ensure header is fully rendered
  setTimeout(updateTOCButtonPosition, 100);

  // Update visibility when the section actually changes, rather than polling
  // twice a second forever (needless battery drain on a low-end phone).
  updateTOCButtonVisibility();
  document.addEventListener('vivaslo:sectionchange', updateTOCButtonVisibility);
}

// Navigate to a section
function navigateToSection(section) {
  // Save current scroll position
  saveScrollPosition();

  // Update state
  state.currentSection = section;

  // Update URL
  const url = new URL(window.location);
  url.searchParams.set('section', section);
  history.pushState({ section }, '', url);

  // Show section
  showSection(section);

  // Save state to localStorage
  saveState();
}

// Announce message to screen readers
function announce(message) {
  const announcer = document.getElementById('announcer');
  if (!announcer) return;

  // Setting the same text twice is a no-op for a live region, so searching
  // for the same term twice would announce nothing the second time. Clearing
  // first forces the change that screen readers listen for.
  announcer.textContent = '';
  window.requestAnimationFrame(() => {
    announcer.textContent = message;
  });
}

// Show a specific section
function showSection(section, updateHistory = true) {
  // Hide all sections
  document.querySelectorAll('.content-section').forEach(sec => {
    sec.hidden = true;
  });

  // Show target section
  const targetSection = document.getElementById(`${section}-section`);
  if (targetSection) {
    targetSection.hidden = false;

    // Restore scroll position
    if (state.scrollPositions[section]) {
      requestAnimationFrame(() => {
        window.scrollTo(0, state.scrollPositions[section]);
      });
    }
  }

  // Update navigation buttons
  document.querySelectorAll('.nav-btn').forEach(btn => {
    const isActive = btn.dataset.section === section;
    btn.classList.toggle('active', isActive);

    // Update aria-current for screen readers
    if (isActive) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });

  // Announce section change to screen readers
  const sectionName = strings.sections[section] || section;
  announce(`${sectionName} ${strings.sections.loaded}`);

  // Update state
  state.currentSection = section;

  // Lets the Index button (and anything else) react without polling
  document.dispatchEvent(new CustomEvent('vivaslo:sectionchange', { detail: { section } }));

  if (updateHistory) {
    const url = new URL(window.location);
    url.searchParams.set('section', section);
    history.replaceState({ section }, '', url);
  }
}

// Load Resources content first (priority for initial render)
async function loadResourcesContent() {
  try {
    // Initialize search index
    state.searchIndex = [];

    // Load Resources markdown
    state.resourcesContent = resourcesMarkdown;

    // Parse and extract directory entries (needed for Resources links)
    state.directoryEntries = extractDirectoryEntries(directoryMarkdown);

    // Render Resources section
    renderResources();

    // NOTE: the search index is deliberately *not* built here. It costs
    // roughly as much as rendering the whole guide (it re-parses every
    // section through marked + DOMPurify a second time), and nobody needs
    // it until they type in the search box. Building it here doubled the
    // time the "Loading resources…" placeholder stayed on screen.
    // ensureSearchIndex() is called from the background step below, and
    // from performSearch() if a search beats it there.

  } catch (error) {
    console.error('Error loading resources:', error);
    showError(strings.errors.loadContent);
  }
}

// Load remaining content (Directory and About) in background
async function loadRemainingContent() {
  try {
    // Load Directory and About markdown
    state.directoryContent = directoryMarkdown;
    state.aboutContent = aboutMarkdown;

    // Render Directory and About sections
    renderDirectory();
    renderAbout();

    // Now that the guide is on screen, pay for the search index.
    ensureSearchIndex();

    // Add directory entries to search index
    state.directoryEntries.forEach((entry, id) => {
      state.searchIndex.push({
        id,
        title: entry.title,
        content: normalizeForSearch(entry.content),
        type: 'directory'
      });
    });

  } catch (error) {
    console.error('Error loading additional content:', error);
  }
}

// Render resources section
function renderResources() {
  const section = document.getElementById('resources-section');

  // Parse markdown and enhance with directory links
  let html = parseMarkdown(state.resourcesContent, state.directoryEntries);

  // Sanitize HTML - configure DOMPurify to keep data attributes
  html = DOMPurify.sanitize(html, {
    ADD_ATTR: ['data-directory-link', 'data-lat', 'data-lon', 'data-zoom', 'data-label', 'data-bounds']
  });

  section.innerHTML = html;

  // Enhance all links (phone, email, external)
  enhanceLinks(section);

  // Enhance tables for mobile responsiveness
  enhanceTables(section);

  // Setup directory link handlers
  setupDirectoryLinks(section);

  // Setup map link handlers
  setupMapLinks(section);

// Add share buttons to section headings
  addSectionShareButtons(section);

  // Transform TOC into icon lozenges
  transformTOCToLozenges(section);
}

// Transform Index into icon lozenges
function transformTOCToLozenges(container) {
  // Find the TOC section
  const tocAnchor = container.querySelector('a[id="table-of-contents"]');
  if (!tocAnchor) return;

  const tocHeading = tocAnchor.closest('h2');
  if (!tocHeading) return;

  // Find the ordered list that follows the TOC heading
  let tocList = tocHeading.nextElementSibling;
  while (tocList && tocList.tagName !== 'OL') {
    tocList = tocList.nextElementSibling;
  }
  if (!tocList) return;

  // Icon mapping - using Unicode emojis as placeholders
  // Can be replaced with custom SVGs later
  const iconMap = {
    // English
    'Hotlines and Emergencies': '📞',
    'Self-Advocacy Tips': '🗣️',
    'Shelter & Housing': '🏠',
    'Property Storage': '📦',
    'Food': '🍴',
    'Water Refill': '💧',
    'Transportation': '🚌',
    'Clothes': '👕',
    'Laundry': '🧺',
    'Showers & Hygiene': '🚿',
    'Health & Medical Care': '⚕️',
    'Drug Use & Recovery': '🪷', // formerly 🔄
    'Tattoo Removal': '✨',
    'End-of-Life Help': '🕊️',
    'Personal Safety': '🛡️',
    'Legal Help': '⚖️',
    'IDs & Documents': '🪪',
    'Mail & PO Boxes': '📬',
    'Banking & Money': '💰',
    'Tax Preparation': '📊',
    'Emergency Financial Help': '💵',
    'Social Security & Benefits': '🏛️',
    'Getting a Job': '💼',
    'Education & Job Training': '📚',
    'Phones & Phone Service': '📱',
    'Internet & Email': '💻',
    'Device Charging': '🔌',
    'Children & Parents': '🚸',
    'Peer Support': '🤝🏽',
    'Recreation & Community': '🏓',
    'Pet Care': '🐾',
    'Disaster Preparedness': '🚨',
    'Advocacy & Organizing': '📢',
    'Free Stuff': '🏺',
    'Other Guides': '📖',
    'Miscellaneous Tips': '💡',
    'Directory': '📇',
    // Spanish
    'Líneas de Ayuda y Emergencias': '📞',
    'Defensa de Sus Derechos': '🗣️',
    'Refugio y Vivienda': '🏠',
    'Guardar Pertenencias': '📦',
    'Alimentos': '🍴',
    'Rellenar Agua': '💧',
    'Transporte': '🚌',
    'Ropa': '👕',
    'Lavandería': '🧺',
    'Duchas e Higiene': '🚿',
    'Salud y Atención Médica': '⚕️',
    'Drogas y Recuperación': '🪷',
    'Eliminación de Tatuajes': '✨',
    'Ayuda al Final de la Vida': '🕊️',
    'Seguridad Personal': '🛡️',
    'Ayuda Legal': '⚖️',
    'Identificaciones y Documentos': '🪪',
    'Correo y Apartados Postales': '📬',
    'Banca y Dinero': '💰',
    'Preparación de Impuestos': '📊',
    'Ayuda Financiera de Emergencia': '💵',
    'Seguro Social y Beneficios': '🏛️',
    'Obtener Empleo': '💼',
    'Educación y Capacitación': '📚',
    'Teléfonos y Servicio Telefónico': '📱',
    'Internet y Correo Electrónico': '💻',
    'Carga de Dispositivos': '🔌',
    'Niños y Padres': '🚸',
    'Apoyo Entre Pares': '🤝🏽',
    'Recreación y Comunidad': '🏓',
    'Cuidado de Mascotas': '🐾',
    'Preparación para Desastres': '🚨',
    'Defensa de Derechos y Organización': '📢',
    'Cosas Gratis': '🏺',
    'Otras Guías': '📖',
    'Directorio': '📇'
  };

  // Generic fallback icon for entries without specific icons
  const genericIcon = '📄';

  // Extract all list items
  const listItems = Array.from(tocList.querySelectorAll('li'));
  const sections = listItems.map(li => {
    const link = li.querySelector('a');
    if (!link) return null;

    const text = link.textContent.trim();
    const href = link.getAttribute('href');
    const icon = iconMap[text] || genericIcon;

    return { text, href, icon };
  }).filter(item => item !== null);

  // Create lozenge grid container
  const lozengeGrid = document.createElement('div');
  lozengeGrid.className = 'toc-lozenge-grid';
  lozengeGrid.setAttribute('role', 'navigation');
  lozengeGrid.setAttribute('aria-label', strings.toc.gridLabel);

  // Create lozenge for each section
  sections.forEach(section => {
    const lozenge = document.createElement('a');
    lozenge.className = 'toc-lozenge';
    lozenge.href = section.href;
    lozenge.setAttribute('aria-label', section.text);

    // Icon span
    const iconSpan = document.createElement('span');
    iconSpan.className = 'toc-lozenge-icon';
    iconSpan.setAttribute('aria-hidden', 'true');
    iconSpan.textContent = section.icon;

    // Text span
    const textSpan = document.createElement('span');
    textSpan.className = 'toc-lozenge-text';
    textSpan.textContent = section.text;

    lozenge.appendChild(iconSpan);
    lozenge.appendChild(textSpan);
    lozengeGrid.appendChild(lozenge);
  });

  // Create wrapper to contain both heading and grid with distinct background
  const wrapper = document.createElement('div');
  wrapper.className = 'toc-section-wrapper';

  // Insert wrapper before the heading
  tocHeading.parentNode.insertBefore(wrapper, tocHeading);

  // Move heading and grid into wrapper
  wrapper.appendChild(tocHeading);
  wrapper.appendChild(lozengeGrid);

  // Remove the original list
  tocList.remove();
}

// Render directory section
function renderDirectory() {
  const section = document.getElementById('directory-section');

  // Parse markdown
  let html = marked.parse(state.directoryContent);

  // Sanitize HTML
  html = DOMPurify.sanitize(html);

  section.innerHTML = html;

  // Enhance all links
  enhanceLinks(section);

  // Enhance tables for mobile responsiveness
  enhanceTables(section);

  // Setup map link handlers
  setupMapLinks(section);

  // Add share buttons to directory section headings
  addSectionShareButtons(section, 'directory');
}

// Render about section
function renderAbout() {
  const section = document.getElementById('about-section');

  // Parse markdown
  let html = marked.parse(state.aboutContent);

  // Sanitize HTML
  html = DOMPurify.sanitize(html);

  section.innerHTML = html;

  // Enhance all links
  enhanceLinks(section);

  // Enhance tables for mobile responsiveness
  enhanceTables(section);
}

// Setup directory link click handlers
function setupDirectoryLinks(container) {
  const directoryLinks = container.querySelectorAll('[data-directory-link]');

  directoryLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const entryId = link.dataset.directoryLink;
      showDirectoryEntry(entryId, link);
    });
  });
}

// Setup map link click handlers
function setupMapLinks(container) {
  const mapLinks = container.querySelectorAll('.map-link[data-lat][data-lon]');

  mapLinks.forEach(link => {
    const lat = parseFloat(link.dataset.lat);
    const lon = parseFloat(link.dataset.lon);
    const zoom = parseInt(link.dataset.zoom) || 15;

    // Set default href to OpenStreetMap
    const osmUrl = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=${zoom}/${lat}/${lon}`;
    link.href = osmUrl;
    // Map links keep opening in a new tab on purpose: handing off to a maps
    // app should not cost the reader their place in the guide. Because it is
    // a new tab, say so in the accessible name.
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    if (!link.hasAttribute('aria-label')) {
      link.setAttribute('aria-label', strings.links.opensInNewTab(link.textContent.trim()));
    }

    // Add onclick handler for platform-specific behavior
    link.onclick = function() {
      // iOS: Use Apple Maps
      if (/iPhone|iPad|iPod/.test(navigator.userAgent)) {
        this.href = `http://maps.apple.com/?ll=${lat},${lon}&z=${zoom}`;
      }
      // Android: Use Google Maps
      else if (/Android/.test(navigator.userAgent)) {
        this.href = `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`;
      }
      // Otherwise use OpenStreetMap (already set as href)

      return true; // Allow the link to be followed
    };
  });
}

/**
 * A scrollable box must be reachable by keyboard, but only when it actually
 * scrolls — otherwise every table in the guide becomes a stop in the tab
 * order. Re-checked on resize and whenever the text size changes.
 */
function updateTableScrollAffordance() {
  document.querySelectorAll('.table-scroll').forEach(wrapper => {
    const scrolls = wrapper.scrollWidth > wrapper.clientWidth + 1;

    if (scrolls) {
      wrapper.setAttribute('tabindex', '0');
      wrapper.setAttribute('role', 'region');
      wrapper.setAttribute('aria-label', strings.tables.scrollLabel);
    } else {
      wrapper.removeAttribute('tabindex');
      wrapper.removeAttribute('role');
      wrapper.removeAttribute('aria-label');
    }
  });
}

// Enhance tables with data-label attributes for responsive mobile display
function enhanceTables(container) {
  const tables = container.querySelectorAll('table');

  tables.forEach(table => {
    // Wrap the table so it scrolls inside its own box. Without this a wide
    // table widens the whole page at large text sizes, and on a phone that
    // pushes the fixed toolbar buttons off the edge of the screen
    // (and forces two-dimensional scrolling — WCAG 1.4.10 Reflow).
    if (!table.parentElement.classList.contains('table-scroll')) {
      const wrapper = document.createElement('div');
      wrapper.className = 'table-scroll';
      table.parentNode.insertBefore(wrapper, table);
      wrapper.appendChild(table);
    }

    // Get all header cells from thead
    const headers = Array.from(table.querySelectorAll('thead th')).map(th => th.textContent.trim());

    // If no headers found, skip this table
    if (headers.length === 0) {
      return;
    }

    // Process all data rows in tbody
    const rows = table.querySelectorAll('tbody tr');
    rows.forEach(row => {
      // Skip rows that are category headers (have th with colspan)
      if (row.querySelector('th[colspan]')) return;

      // Add data-label to each td based on corresponding header
      const cells = row.querySelectorAll('td');
      cells.forEach((cell, index) => {
        if (index < headers.length && headers[index]) {
          cell.setAttribute('data-label', headers[index]);
        }
      });
    });
  });
}

// Add share buttons to section headings
function addSectionShareButtons(container, sectionName = 'resources') {
  // Find all h2 and h3 headings with anchor IDs
  const headings = container.querySelectorAll('h2, h3');

  headings.forEach(heading => {
    // Look for anchor element inside heading
    const anchor = heading.querySelector('a[id]');
    if (!anchor) return;

    const anchorId = anchor.getAttribute('id');
    const sectionTitle = anchor.textContent.trim();

    // Create URL for this section
    const sectionUrl = `${window.location.origin}${window.location.pathname}?section=${sectionName}#${anchorId}`;

    // Create and add share button
    const shareBtn = createSectionShareButton(sectionTitle, sectionUrl);

    // Add the button before the heading text. Layout lives in CSS
    // (.has-share-button) rather than inline styles.
    heading.classList.add('has-share-button');

    heading.insertBefore(shareBtn, heading.firstChild);
  });
}

// Setup directory overlay
function setupDirectoryOverlay() {
  const overlay = document.getElementById('directory-overlay');
  const closeBtn = overlay.querySelector('.close-btn');
  const feedbackBtn = overlay.querySelector('.directory-feedback-btn');

  // Close on button click
  closeBtn.addEventListener('click', hideDirectoryOverlay);

  // Feedback button click
  feedbackBtn.addEventListener('click', () => {
    // Trigger feedback modal (the feedback system will handle opening it)
    const feedbackButton = document.getElementById('feedback-button');
    if (feedbackButton) {
      feedbackButton.click();
    }
  });

  // Close on overlay click (outside modal)
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      hideDirectoryOverlay();
    }
  });

  // Close on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !overlay.hidden) {
      hideDirectoryOverlay();
    }
  });
}

// Show a specific directory entry in overlay
function showDirectoryEntry(entryId, trigger) {
  const entry = state.directoryEntries.get(entryId);

  if (!entry) {
    console.error('Directory entry not found:', entryId);
    return;
  }

  // Store current directory entry for feedback context
  state.currentDirectoryEntry = {
    id: entryId,
    title: entry.title
  };

  const overlay = document.getElementById('directory-overlay');
  const content = overlay.querySelector('.directory-content');

  // Parse entry content with directory link conversion
  let html = parseMarkdown(entry.content, state.directoryEntries);

  // Sanitize HTML - preserve data attributes
  html = DOMPurify.sanitize(html, {
    ADD_ATTR: ['data-directory-link', 'data-lat', 'data-lon', 'data-zoom', 'data-label', 'data-bounds']
  });

  content.innerHTML = `<div class="directory-entry">${html}</div>`;

  // Setup the share button in the header
  const shareBtn = overlay.querySelector('.directory-share-btn');
  if (shareBtn) {
    // Remove any existing click handlers
    const newShareBtn = shareBtn.cloneNode(true);
    shareBtn.parentNode.replaceChild(newShareBtn, shareBtn);

    // Add new click handler
    newShareBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();

      // Create URL with section=directory and anchor to the entry
      const url = `${window.location.origin}${window.location.pathname}?section=directory#${entryId}`;

      const shareData = {
        title: strings.share.directoryEntry.title(entry.title),
        text: strings.share.directoryEntry.text(entry.title),
        url: url
      };

      if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
        try {
          await navigator.share(shareData);
          // After successful share, show QR code option
          showNotification(strings.share.notifications.shareComplete, url);
        } catch (err) {
          if (err.name !== 'AbortError') {
            console.error('Share failed:', err);
            copyToClipboard(url, strings.share.notifications.entryLinkCopied);
          }
        }
      } else {
        // Copy directory entry link
        copyToClipboard(url, strings.share.notifications.entryLinkCopied);
      }
    });

    // Update aria-label with entry title
    newShareBtn.setAttribute('aria-label', strings.share.directoryEntry.buttonAriaLabel(entry.title));
  }

  // Enhance links in the modal (phone, email, external)
  enhanceLinks(content);

  // Enhance tables for mobile responsiveness
  enhanceTables(content);

  // Setup directory link handlers within the modal
  setupDirectoryLinks(content);

  // Setup map link handlers within the modal
  setupMapLinks(content);

  // Start on the name, so it is read before the buttons. VoiceOver only reads
  // the next entry's name if the element is new.
  const oldTitle = document.getElementById('directory-entry-title');
  const entryTitle = oldTitle.cloneNode();
  entryTitle.textContent = entry.title;
  oldTitle.replaceWith(entryTitle);

  // Show overlay with dialog semantics, focus trap and background inerting
  openModal(overlay, {
    labelledBy: 'directory-entry-title',
    initialFocus: entryTitle,
    trigger
  });
}

// Hide directory overlay
function hideDirectoryOverlay() {
  const overlay = document.getElementById('directory-overlay');
  if (overlay.hidden) return;

  // Returns focus to the link that opened the entry
  closeModal(overlay);

  // Clear current directory entry from state
  state.currentDirectoryEntry = null;
}

// Index of the currently highlighted search result (-1 = none)
let activeResultIndex = -1;

// Whether the resource-section search index has been built yet. See
// ensureSearchIndex().
let searchIndexBuilt = false;

// Setup search functionality
function setupSearch() {
  const searchInput = document.getElementById('search-input');
  const searchResults = document.getElementById('search-results');
  let searchTimeout;

  searchInput.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      performSearch(e.target.value);
    }, 300); // Debounce search
  });

  // Keyboard operation of the results list (ARIA combobox pattern)
  searchInput.addEventListener('keydown', (e) => {
    const options = getResultOptions();

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (options.length === 0) {
          // Re-open results for the current query if they were dismissed
          if (searchInput.value.trim().length >= 2) performSearch(searchInput.value);
          return;
        }
        setActiveResult(activeResultIndex + 1 >= options.length ? 0 : activeResultIndex + 1);
        break;

      case 'ArrowUp':
        e.preventDefault();
        if (options.length === 0) return;
        setActiveResult(activeResultIndex <= 0 ? options.length - 1 : activeResultIndex - 1);
        break;

      case 'Home':
        if (options.length === 0) return;
        e.preventDefault();
        setActiveResult(0);
        break;

      case 'End':
        if (options.length === 0) return;
        e.preventDefault();
        setActiveResult(options.length - 1);
        break;

      case 'Enter':
        if (activeResultIndex >= 0 && options[activeResultIndex]) {
          e.preventDefault();
          activateResult(options[activeResultIndex]);
        }
        break;

      case 'Escape':
        if (!searchResults.hidden) {
          e.preventDefault();
          clearSearchResults();
        } else if (searchInput.value) {
          searchInput.value = '';
        }
        break;

      case 'Tab':
        // Moving on closes the list; never trap the user in it
        clearSearchResults();
        break;
    }
  });

  // Close search results when clicking outside
  document.addEventListener('click', (e) => {
    if (!searchInput.contains(e.target) && !searchResults.contains(e.target)) {
      clearSearchResults();
    }
  });

  // Keep results open when clicking inside search input
  searchInput.addEventListener('click', (e) => {
    e.stopPropagation();
    if (searchInput.value.trim().length >= 2) {
      performSearch(searchInput.value);
    }
  });
}

// All currently rendered result options
function getResultOptions() {
  return Array.from(document.querySelectorAll('#search-listbox .search-result-item'));
}

// Highlight one result and point aria-activedescendant at it
function setActiveResult(index) {
  const options = getResultOptions();
  const searchInput = document.getElementById('search-input');

  options.forEach((opt, i) => {
    const isActive = i === index;
    opt.classList.toggle('is-active', isActive);
    opt.setAttribute('aria-selected', isActive ? 'true' : 'false');
  });

  activeResultIndex = index;

  if (index >= 0 && options[index]) {
    searchInput.setAttribute('aria-activedescendant', options[index].id);
    options[index].scrollIntoView({ block: 'nearest' });
  } else {
    searchInput.removeAttribute('aria-activedescendant');
  }
}

// Open whatever a result points at
function activateResult(item) {
  const type = item.dataset.resultType;
  const id = item.dataset.resultId;

  if (type === 'directory') {
    showDirectoryEntry(id);
  } else if (type === 'resource-section') {
    navigateToResourceSection(id);
  } else {
    navigateToSection('resources');
  }

  clearSearchResults();
}

// Normalize text for search by converting unicode quotes/apostrophes to ASCII equivalents
function normalizeForSearch(text) {
  return text
    // Convert curly single quotes and apostrophes to straight apostrophe
    .replace(/[\u2018\u2019\u201B]/g, "'")  // ' ' ‛ -> '
    // Convert curly double quotes to straight quotes
    .replace(/[\u201C\u201D]/g, '"')  // " " -> "
    // Convert other apostrophe-like characters
    .replace(/[\u02BC\u02C8]/g, "'")  // ʼ ˈ -> '
    .toLowerCase();
}


/**
 * Build the resource-section search index, once.
 *
 * Called from the background step after first paint, and from performSearch()
 * for anyone who searches before that step has run. The guard makes the
 * second caller free and stops sections being indexed twice.
 */
function ensureSearchIndex() {
  if (searchIndexBuilt) return;
  searchIndexBuilt = true;
  indexResourceSections();
}

// Extract and index individual sections from Resource Guide
function indexResourceSections() {
  const markdown = state.resourcesContent;

  // Find all h1, h2, and h3 headings with anchor IDs
  // Format: # <a id="section-id">Section Name</a>
  // or:     ## <a id="section-id">Section Name</a>
  // or:     ### <a id="section-id">Section Name</a>
  const sectionRegex = /^(#{1,3})\s*<a\s+id="([^"]+)"[^>]*>([^<]+)<\/a>/gm;

  let match;
  const sections = [];

  // Find all section positions
  while ((match = sectionRegex.exec(markdown)) !== null) {
    const level = match[1].length; // 1 for h1, 2 for h2, 3 for h3
    sections.push({
      level: level,
      id: match[2],
      title: match[3].trim(),
      start: match.index,
      headerEnd: match.index + match[0].length
    });
  }

  // Extract content for each section
  sections.forEach((section, index) => {
    const nextSection = sections[index + 1];
    const maxEnd = nextSection ? nextSection.start : markdown.length;

    // Get content up to next section of same or higher level
    let nextSameOrHigher = nextSection;
    for (let i = index + 1; i < sections.length; i++) {
      if (sections[i].level <= section.level) {
        nextSameOrHigher = sections[i];
        break;
      }
    }

    const contentEnd = nextSameOrHigher ? nextSameOrHigher.start : markdown.length;
    const content = markdown.slice(section.headerEnd, contentEnd);

    // Convert to text for searching
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = DOMPurify.sanitize(marked.parse(content));
    const contentText = normalizeForSearch(tempDiv.textContent);

    state.searchIndex.push({
      id: section.id,
      title: section.title,
      content: contentText,
      type: 'resource-section',
      level: section.level
    });
  });
}

// Common stop words to ignore in search
const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from',
  'has', 'he', 'in', 'is', 'it', 'its', 'of', 'on', 'that', 'the',
  'to', 'was', 'will', 'with'
]);

// Perform search
function performSearch(query) {
  const searchInput = document.getElementById('search-input');

  if (!query || query.length < 2) {
    clearSearchResults();
    return;
  }

  // The index is normally built in the background right after first paint,
  // but that step is scheduled with requestAnimationFrame and a background
  // tab can starve it indefinitely. Search must never depend on it.
  ensureSearchIndex();

  query = normalizeForSearch(query);
  const queryTerms = query.split(/\s+/).filter(t => t.length > 0);

  // Filter out stop words for term matching, but keep them for phrase matching
  const significantTerms = queryTerms.filter(term => !STOP_WORDS.has(term));

  // Search and score results
  const results = state.searchIndex
    .map(item => {
      const titleLower = normalizeForSearch(item.title);
      const contentLower = item.content;

      // Calculate relevance score
      let score = 0;

      // Exact phrase match in title is highest priority
      if (titleLower === query) {
        score += 100;
      } else if (titleLower.includes(query)) {
        score += 50;
      }

      // Significant term matches in title
      significantTerms.forEach(term => {
        if (titleLower.includes(term)) {
          score += 10;
        }
      });

      // Exact phrase matches in content (higher weight)
      const phraseMatches = (contentLower.match(new RegExp(query, 'gi')) || []).length;
      score += phraseMatches * 5;

      // Individual significant term matches in content (lower weight)
      significantTerms.forEach(term => {
        const termMatches = (contentLower.match(new RegExp(`\\b${term}\\b`, 'gi')) || []).length;
        score += termMatches;
      });

      // Extract context snippet
      const snippet = extractSnippet(contentLower, query, queryTerms);

      if (score > 0) {
        return {
          ...item,
          score,
          snippet
        };
      }
      return null;
    })
    .filter(result => result !== null)
    .sort((a, b) => b.score - a.score);

  // Update aria-expanded before displaying results
  if (searchInput) {
    searchInput.setAttribute('aria-expanded', 'true');
  }

  displaySearchResults(results, query);

  // Announce results to screen readers
  const resultCount = results.length;
  if (resultCount === 0) {
    announce(`${strings.search.noResults} ${query}`);
  } else {
    announce(`${strings.search.resultCount(resultCount)} ${strings.search.resultsFor(query)}`);
  }
}

// Clean markdown syntax from text for display
function cleanMarkdown(text) {
  return text
    // Remove HTML comments
    .replace(/<!--[\s\S]*?-->/g, '')
    // Remove HTML tags (prevents unclosed tags from breaking DOM structure)
    .replace(/<[^>]*>/g, '')
    // Remove markdown links but keep link text: [text](url) -> text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // Remove markdown image syntax: ![alt](url) -> alt
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    // Remove bold/italic: **text** or *text* -> text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    // Remove headers: ## text -> text
    .replace(/^#{1,6}\s+/gm, '')
    // Remove blockquote markers
    .replace(/^>\s+/gm, '')
    // Remove list markers
    .replace(/^[\s]*[-*+]\s+/gm, '')
    .replace(/^[\s]*\d+\.\s+/gm, '')
    // Remove extra whitespace
    .replace(/\s+/g, ' ')
    .trim();
}

// Extract context snippet around search query
function extractSnippet(content, query, queryTerms) {
  const snippetLength = 150;

  // Clean and normalize the content first
  const cleanedContent = cleanMarkdown(content);
  const normalizedContent = normalizeForSearch(cleanedContent);

  const queryIndex = normalizedContent.indexOf(query);

  if (queryIndex !== -1) {
    // Found exact query match
    const start = Math.max(0, queryIndex - 50);
    const end = Math.min(normalizedContent.length, queryIndex + query.length + 100);
    let snippet = normalizedContent.slice(start, end);

    // Trim to word boundaries
    if (start > 0) {
      const spaceIndex = snippet.indexOf(' ');
      if (spaceIndex !== -1) {
        snippet = '...' + snippet.slice(spaceIndex + 1);
      }
    }
    if (end < normalizedContent.length) {
      const lastSpaceIndex = snippet.lastIndexOf(' ');
      if (lastSpaceIndex !== -1) {
        snippet = snippet.slice(0, lastSpaceIndex) + '...';
      }
    }

    return snippet;
  }

  // Try to find first significant query term
  const significantTerms = queryTerms.filter(term => !STOP_WORDS.has(term));
  if (significantTerms.length > 0) {
    for (const term of significantTerms) {
      const termIndex = normalizedContent.indexOf(term);
      if (termIndex !== -1) {
        const start = Math.max(0, termIndex - 50);
        const end = Math.min(normalizedContent.length, termIndex + snippetLength);
        let snippet = normalizedContent.slice(start, end);

        if (start > 0) {
          const spaceIndex = snippet.indexOf(' ');
          if (spaceIndex !== -1) {
            snippet = '...' + snippet.slice(spaceIndex + 1);
          }
        }
        if (end < normalizedContent.length) {
          const lastSpaceIndex = snippet.lastIndexOf(' ');
          if (lastSpaceIndex !== -1) {
            snippet = snippet.slice(0, lastSpaceIndex) + '...';
          }
        }

        return snippet;
      }
    }
  }

  // Fallback: return beginning of content
  let snippet = normalizedContent.slice(0, snippetLength);
  if (normalizedContent.length > snippetLength) {
    const lastSpaceIndex = snippet.lastIndexOf(' ');
    if (lastSpaceIndex !== -1) {
      snippet = snippet.slice(0, lastSpaceIndex) + '...';
    }
  }
  return snippet;
}

// Highlight query terms in text
function highlightMatches(text, query) {
  // Query is already normalized from performSearch
  const queryTerms = query.split(/\s+/).filter(t => t.length > 0);
  const significantTerms = queryTerms.filter(term => !STOP_WORDS.has(term));
  let highlightedText = text;

  // Try to highlight the full query phrase first (if it appears)
  const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const phraseRegex = new RegExp(`(${escapedQuery})`, 'gi');
  highlightedText = highlightedText.replace(phraseRegex, '<mark>$1</mark>');

  // Then highlight significant individual terms if they're not already highlighted
  significantTerms.forEach(term => {
    const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const termRegex = new RegExp(`(?<!<mark>)(\\b${escapedTerm}\\b)(?![^<]*</mark>)`, 'gi');
    highlightedText = highlightedText.replace(termRegex, '<mark>$1</mark>');
  });

  // TalkBack skips a search result that contains a plain <mark>
  return highlightedText.replaceAll('<mark>', '<mark role="none">');
}

// Display search results
function displaySearchResults(results, query) {
  const searchResultsEl = document.getElementById('search-results');

  if (results.length === 0) {
    showNoResults(query);
    return;
  }

  // Build results HTML
  let html = '';

  results.forEach((result, index) => {
    let typeLabel;
    if (result.type === 'directory') {
      typeLabel = strings.search.directoryEntry;
    } else if (result.type === 'resource-section') {
      if (result.level === 1) {
        typeLabel = strings.search.resourceGuide;
      } else if (result.level === 2) {
        typeLabel = strings.search.resourceSection;
      } else if (result.level === 3) {
        typeLabel = strings.search.resourceSubsection;
      } else {
        typeLabel = strings.search.resourceGuide;
      }
    } else {
      typeLabel = strings.search.resourceGuide;
    }

    const highlightedSnippet = highlightMatches(result.snippet, query);

    html += `
      <li class="search-result-item" role="option" id="search-option-${index}" aria-selected="false" data-result-type="${result.type}" data-result-id="${result.id}">
        <span class="search-result-title">${escapeHtml(result.title)}</span>
        <span class="search-result-type">${typeLabel}</span>
        <span class="search-result-snippet">${highlightedSnippet}</span>
      </li>
    `;
  });

  // The count sits outside the listbox: a listbox may only contain options
  const headerEl = document.getElementById('search-results-header');
  if (headerEl) headerEl.textContent = strings.search.found(results.length);

  const listbox = document.getElementById('search-listbox');
  listbox.innerHTML = html;
  listbox.hidden = false;
  searchResultsEl.hidden = false;

  // Nothing is highlighted until the user presses an arrow key
  setActiveResult(-1);

  // Add click handlers
  listbox.querySelectorAll('.search-result-item').forEach(item => {
    item.addEventListener('click', () => activateResult(item));
  });
}

// Escape text destined for innerHTML
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function jumpToAnchor(anchor) {
  anchor.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
  anchor.tabIndex = -1;
  anchor.focus({ preventScroll: true });
}

// Navigate to a specific section within Resources
function navigateToResourceSection(anchorId) {
  // Save current scroll position
  saveScrollPosition();

  // Update state
  state.currentSection = 'resources';

  // Update URL with section fragment
  const url = new URL(window.location);
  url.searchParams.set('section', 'resources');
  url.hash = anchorId;
  history.pushState({ section: 'resources', anchor: anchorId }, '', url);

  // Show resources section
  showSection('resources', false);

  // Save state
  saveState();

  // Wait for render to complete, then scroll to anchor
  requestAnimationFrame(() => {
    setTimeout(() => {
      // Try to find the anchor element
      const anchor = document.getElementById(anchorId);

      if (anchor) {
        // Use browser's native scroll with scroll-padding-top
        // This automatically accounts for the dynamic header height
        jumpToAnchor(anchor);
      } else {
        console.warn('Anchor not found:', anchorId);
        // Fallback: try to scroll to top of resources
        window.scrollTo({ top: 0, behavior: scrollBehavior() });
      }
    }, 150);
  });
}

// Clear search results
function clearSearchResults() {
  const searchResultsEl = document.getElementById('search-results');
  const searchInput = document.getElementById('search-input');

  const listbox = document.getElementById('search-listbox');
  const headerEl = document.getElementById('search-results-header');

  searchResultsEl.hidden = true;
  if (listbox) listbox.innerHTML = '';
  if (headerEl) headerEl.textContent = '';

  activeResultIndex = -1;

  // Reset combobox state on the search input
  if (searchInput) {
    searchInput.setAttribute('aria-expanded', 'false');
    searchInput.removeAttribute('aria-activedescendant');
  }
}

// Show no results message
function showNoResults(query) {
  const searchResultsEl = document.getElementById('search-results');
  const listbox = document.getElementById('search-listbox');
  const headerEl = document.getElementById('search-results-header');

  if (listbox) listbox.innerHTML = '';
  if (headerEl) {
    headerEl.textContent = `${strings.search.noResults} "${query}"`;
  }

  activeResultIndex = -1;
  searchResultsEl.hidden = false;
}

// Show error message
function showError(message) {
  const sections = document.querySelectorAll('.content-section');
  sections.forEach(section => {
    section.innerHTML = `<div class="error">${message}</div>`;
  });
}

// Save current scroll position
function saveScrollPosition() {
  state.scrollPositions[state.currentSection] = window.scrollY;
}

// Save state to localStorage
function saveState() {
  try {
    localStorage.setItem('appState', JSON.stringify({
      currentSection: state.currentSection,
      scrollPositions: state.scrollPositions
    }));
  } catch (error) {
    console.error('Error saving state:', error);
  }
}

// Restore state from localStorage
function restoreState() {
  try {
    const savedState = localStorage.getItem('appState');
    if (savedState) {
      const parsed = JSON.parse(savedState);
      state.currentSection = parsed.currentSection || 'resources';
      state.scrollPositions = parsed.scrollPositions || {};
    }

    // Check URL for section parameter
    const params = new URLSearchParams(window.location.search);
    const urlSection = params.get('section');
    if (urlSection) {
      state.currentSection = urlSection;
    }
  } catch (error) {
    console.error('Error restoring state:', error);
  }
}

// Update last modified date
function updateLastModifiedDate() {
  const dateElement = document.getElementById('last-update-date');
  if (!dateElement) return;

  // BUILD_DATE is stamped in at build time by vite.config.js. Falling back to
  // "now" would claim the guide was updated the moment the page loaded, which
  // is worse than saying nothing.
  const buildDate = typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : null;
  if (!buildDate) {
    dateElement.textContent = '';
    return;
  }

  const locale = getCurrentLanguage() === 'es' ? 'es-MX' : 'en-US';
  dateElement.textContent = new Date(buildDate).toLocaleDateString(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

// Start the app
init();
