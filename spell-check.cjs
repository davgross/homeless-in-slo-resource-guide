#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

// Custom whitelist for domain-specific terms
const WHITELIST = new Set([
  // Organizations, agencies, programs, and services
  'ACLU', 'Acres', 'Aegis', 'Aevum', 'Agape', 'AirTalk', 'Alano', 'Alateen', 'AlertSLO', 'Arise',
  'Bangers', 'BarreConnect', 'beermoney', 'BenefitsCal', 'BHBH', 'BikeLink', 'BlackHorse',
  'Brainfuse', 'Brookside', 'CalAIM', 'CalConnect', 'Calendly', 'CalFRESH', 'CalFresh',
  'CalRecycle', 'Caltrans', 'CalWORKS', 'CalWORKs', 'CancerCare', 'CAPSLO', 'CASA', 'CCADRC', 'CCATC', 'CCDS',
  'CenCal', 'CES', 'CHC', 'Cloudflare', 'CloudLibrary', 'CoastHills', 'craigslist', 'Cuesta', 'Denti',
  'EBSCOlearning', 'ECHO', 'Eckerd', 'eLearning', 'EmergencySlo', 'enTouch', 'EPaCE', 'EyeCare',
  'FamilyPACT', 'FindYourAlly', 'Fishes', 'flexercise', 'FlexJobs', 'Foodshare', 'Freecycle',
  'GALA', 'Genoa', 'GLAD', 'GriefShare', 'Gryphon', 'Hab', 'Habilitation', 'HASLO', 'HCHP',
  'HealthWell', 'HelpNow', 'HelpSLO', 'HiCAP', 'HiSET', 'Homekey', 'HomeShare', 'HouseKeys', 'HSP', 'IHSS',
  'InfantSEE', 'Intergroup', 'iRideshare', 'Isabell', 'Kanopy', 'KOA', 'Kreuzberg', 'Kritter',
  'LearningExpress', 'LifeLine', 'Lifepoint', 'Lifesigns', 'LifeSteps', 'LinkedIn', 'Loaves',
  'Lumina', 'LyonHeart', 'MakerSpace', 'MaMa', 'Medi', 'Medi-Cal', 'MedStop', 'MHET', 'Middlehouse',
  'Mindbody', 'MISP', 'moovit', 'myEDD', 'MyHouseKeys', 'NAMI', 'Nar', 'Narateen', 'NavSLO',
  'NeedyMeds', 'NeighborAid', 'nitiative', 'Noor', 'OnLaw', 'Orfalea', 'Overeaters', 'Paratransit',
  'ParentConnectionSLO', 'Parkwood', 'PathPoint', 'PrepareSLO', 'ProCitizen', 'Rapha',
  'RecycleFest', 'ReMaker', 'Removery', 'ReStore', 'RiderPortal', 'RTA', 'Runabout', 'Safeline',
  'SESLOC', 'SkillsBuild', 'SLOCo', 'SLOCOG', 'SLOLAF', 'SmartShare', 'StateSideLegal', 'Sunny',
  'Terrace', 'Tikva', 'TMHA', 'TotalAssist', 'TranzCentralCoast', 'Tri', 'UndocuSupport', 'UnitedHealthcare',
  'Universalists', 'Vento', 'VetWell', 'Vineyard', 'Vituity', 'VivaSLO', 'Warmline', 'Waterman',
  'WestLaw', 'WIC', 'Womenade', 'YMCA', 'YouthWorks', 'Zumba',

  // Common abbreviations
  'Alt', 'App', 'app', 'CalJOBS', 'Cmd', 'CRV', 'Ctrl', 'DMV', 'ESL', 'Fi', 'GED', 'LGBTQ',
  'LGBTQ+', 'LGBTQIA', 'MRI', 'PC290', 'PDF', 'RV', 'RVs', 'SoCal', 'SSA', 'SSDI', 'SSI', 'STD',
  'TDD', 'TTY', 'URL', 'URLs', 'Wi',

  // Days and times
  'am', 'Fr', 'Fri', 'M-F', 'M-Th', 'Mo', 'Mon', 'pm', 'Sa', 'Sat', 'Su', 'Sun', 'Th', 'Thu', 'Tu',
  'Tu-Sa', 'Tue', 'We', 'Wed',

  // Place names
  'Arroyo', 'Atascadero', 'Avila', 'Balay', 'Barka', 'Baywood', 'Betteravia', 'Callender',
  'Cambria', 'Camino', 'Carmel', 'Cayucos', 'Cotchett', 'Creston', 'Cuyama', 'El', 'Estero',
  'Goleta', 'Grande', 'Grover', 'Guadalupe', 'Halcyon', 'Ko', 'Laguna', 'Leoni', 'Lompoc', 'Los',
  'Luis', 'Margarita', 'Maria', 'Miguel', 'Morro', 'Moylan', 'Nipomo', 'Obispo', 'Oceano', 'Orcutt',
  'Osos', 'Paso', 'Pismo', 'Robles', 'Rockaway', 'San', 'Santa', 'Shamel', 'Shandon', 'Simeon',
  'SLO', 'Solana', 'Templeton', 'Tiburon', 'Toscano', 'Ventura', 'Woodlands', 'Wye', 'Ynez',

  // Street types and names
  'Aerovista', 'Ardilla', 'Ave', 'Bannon', 'Bayview', 'Bello', 'Beurden', 'Bluerock', 'Blvd',
  'Breck', 'Brizzolara', 'Broad', 'Cabrillo', 'Calle', 'Campo', 'Carmelita', 'Cass', 'Cerro',
  'Chorro', 'Cir', 'Clarkie', 'Corrida', 'Crocker', 'Ct', 'Curbaril', 'Dalidio', 'Descanso', 'Dr',
  'Earthwood', 'Empleo', 'Empresa', 'Entrada', 'Esparto', 'Eto', 'Farroll', 'Fel', 'Fernwood',
  'Ferrini', 'Ferrocarril', 'Fiero', 'Foothill', 'Fredericks', 'Higuera', 'Hollister', 'Islay',
  'Jacinto', 'Johnson', 'Junipero', 'Kendall', 'Kilbern', 'Lawton', 'Leff', 'Ln', 'Loma',
  'Longbranch', 'Loomis', 'Lucerne', 'Madera', 'Manzanita', 'Mariquita', 'Marsh', 'Monterey',
  'Napa', 'Niblick', 'Nickerson', 'Noveno', 'Oceanaire', 'Oceano', 'Olivos', 'Palma', 'Parkview',
  'Paseo', 'Pecho', 'Pereira', 'Phillips', 'Pinecove', 'Pineridge', 'Pkwy', 'Pl', 'Portola',
  'Posada', 'Powerline', 'Prado', 'Quintana', 'Ranchita', 'Rd', 'Rockview', 'Romauldo', 'Sandydale',
  'Southwood', 'St', 'Stoneridge', 'Sunnyside', 'Tamson', 'Tefft', 'Theatre', 'Tierra', 'Tolosa',
  'Toro', 'Trigo', 'Trouville', 'Tulare', 'Viento', 'Viscano', 'Wavertree', 'Wessels', 'Weymouth',
  'Woodbridge', 'Ysabel', 'Zaca',

  // Personal Names
  'Agama', 'Anaya', 'Anna', 'Ariana', 'Ashlynn', 'Beres', 'Bruse', 'Butz', 'Clark', 'Cleaver',
  'Deanna', 'DeVaul', 'Dowler', 'Esther', 'Grayson', 'Jauregui', 'Judson', 'Lamore', 'Layne',
  'LeGrande', 'Lizzie', 'Macadero', 'Madonna', 'Marvin', 'Nielson', 'Pascual', 'Rocio', 'Rossi',
  'Rupe', 'Scurich', 'Spooner', 'Vania', 'Villalobos', 'Willow', 'Woodson',

  // Misc, and valid words that might otherwise be flagged
  'amyotrophic', 'analytics', 'apps', 'benzodiazepine', 'benzodiazepines', 'bocce', 'bootcamp',
  'bootcamps', 'breathwork', 'buprenorphine', 'café', 'carpool', 'carpooling', 'checkbox',
  'coinsurance', 'contactless', 'copay', 'copayment', 'copayments', 'copays', 'COVID', 'COVID-19',
  'cybersecurity', 'DD214', 'décor', 'deductible', 'detox', 'dodgeball', 'DOMPurify', 'dropdown',
  'eligibility', 'email', 'farmworker', 'farmworkers', 'fentanyl', 'habeas', 'hemoccult', 'homebound',
  'homebuilding', 'homeless', 'homelessness', 'homeownership', 'hotline', 'hotspot', 'hotspots',
  'houseless', 'hydrocortisone', 'iCloud', 'ineligible', 'inpatient', 'iPhones', 'jobseekers',
  'Latinx', 'Leaflet', 'lengthy', 'login', 'Lyft', 'mahjong', 'md', 'meds', 'mentorship',
  'microchipping', 'mimetext', 'motorhome', 'myeloma', 'NaloxBoxes', 'Naloxone', 'naloxone', 'Narcan',
  'nonprofit', 'ODbL', 'OK', 'ok', 'Okay', 'okay', 'onboarding', 'OpenDyslexic', 'OpenStreetMap',
  'opioid', 'outpatient', 'pantries', 'parolee', 'parolees', 'pickleball', 'pilates', 'prediabetes',
  'preparer', 'prosthetics', 'psych', 'psychiatric', 'psychiatry', 'psychology', 'pupillary', 'pwa', 'qigong',
  'rangeland', 'recuperative', 'recycler', 'recyclers', 'rehab', 'rehousing', 'respite',
  'responders', 'résumé', 'rideshare', 'ridesharing', 'Rummikub', 'signup', 'smartphone',
  'smartphones', 'sober', 'sobering', 'sobriety', 'strengths', 'Suboxone', 'suboxone', 'subreddit',
  'subsidize', 'subsidized', 'symptom', 'symptoms', 'syndrome', 'syndromes', 'tai', 'telehealth',
  'telemedicine', 'thrift', 'thrifting', 'transmasculine', 'Uber', 'unburned', 'uncategorized',
  'underinsured', 'underserved', 'unenrolled', 'unhoused', 'uninsured', 'unpermitted',
  'unsheltered', 'vanpool', 'vet', 'veteran', 'veterans', 'vets', 'victimizer', 'VitalChek', 'Vite',
  'vite', 'voicemail', 'waitlist', 'waitlisted', 'waitlisting', 'website', 'Wi-Fi',

  // Brand names of medicines
  'Consta', 'Invega', 'Invokana', 'Risperdal', 'Symtuza',

  // Hyphenated prefixes
  'pre', 'tri',

  // Common contractions and informal
//  "aren't", "can't", "couldn't", "didn't", "doesn't", "don't", "hadn't", "hasn't", "haven't",
//  "here's", "isn't", "it's", "shouldn't", "that's", "there's", "they're", "wasn't", "we're",
//  "weren't", "what's", "where's", "who's", "won't", "wouldn't", "you're", "you've",

  "aren’t", "can’t", "couldn’t", "didn’t", "doesn’t", "don’t", "hadn’t", "hasn’t", "haven’t",
  "here’s", "isn’t", "it’s", "shouldn’t", "that’s", "there’s", "they’re", "wasn’t", "we’re",
  "weren’t", "what’s", "where’s", "who’s", "won’t", "wouldn’t", "you’re", "you’ve",

  // Possessives
//  "else's", "Foxy's", "Poly's",
  "else’s", "Foxy’s", "Poly’s",
  
  // Spanish and Latin
  'brisas', 'buena', 'capita', 'cetera', 'corazón', 'cortina', 'd’Arroyo', 'de', 'del', 'Español',
  'español', 'et', 'familia', 'generación', 'Indigena', 'listos', 'Mixteco', 'norte', 'nueva',
  'por', 'todo',
]);

// Extra words accepted only on the Spanish pages (Spanish words the
// Spanish aspell dictionary lacks; English names are already accepted via
// the English dictionary and WHITELIST)
const SPANISH_WHITELIST = new Set([
  // Valid Spanish words missing from the aspell-es dictionary (last updated 2008)
  'amiotrófica', 'anticoncepción', 'autoayuda', 'bungaló', 'buprenorfina', 'cápita', 'carritos',
  'ciberseguridad', 'conductual', 'congelantes', 'contras', 'copago', 'copagos', 'currículums',
  'desactualizada', 'desescalada', 'discontinuarlo', 'empoderamiento', 'enrutado', 'fentanilo',
  'habitacionales', 'hidrocortisona', 'íconos', 'intoxicantes', 'kínder', 'lijadoras',
  'mamografías', 'membresía', 'membresías', 'membretado', 'menopáusicos', 'mentoría', 'metadona', 'mieloma',
  'microcréditos', 'mixteco', 'multipropósito', 'naloxona', 'opioides', 'optometría', 'papanicolaou',
  'paramédicos', 'pimpón', 'póker', 'postparto', 'postraumático', 'prepagada', 'quiropráctico',
  'reacondicionada', 'reacondicionadas', 'realojamiento', 'recortador', 'rehabilitativa',
  'sanitizador', 'serle', 'softbol', 'subrepresentados', 'subsección', 'terminalmente', 'toallitas',
  'tutoriales', 'videollamada',

  // Proper names in their Spanish form
  'Haití', 'Paúl',
].map(w => w.toLowerCase()));

function shouldSkipSpanish(word) {
  return SPANISH_WHITELIST.has(word) || SPANISH_WHITELIST.has(word.toLowerCase());
}

// Simple dictionary of common words (you could expand this or use a larger dictionary)
const BASIC_DICTIONARY = new Set([
  // This would normally be much larger, but for demonstration purposes
  // We'll rely mostly on the whitelist and basic checks
]);

// Patterns to skip
const SKIP_PATTERNS = [
  /^https?/i,                // Starts with http or https (any URL)
  /^ftp/i,                   // Starts with ftp
  /^www\./i,                 // Starts with www.
  /^mailto:/i,               // Email links
  /^tel:/i,                  // Phone links
  /^sms:/i,                  // SMS links
  /\.(org|com|gov|edu|net|io|co|uk|us|ca|au|church|info|biz|guide)$/i,  // Ends with domain extension
  /^\d{3}-\d{3}-\d{4}/,      // Phone numbers
  /^\d+$/,                   // Pure numbers
  /^[A-Z]{2,}$/,             // All caps (likely acronyms not in whitelist)
  /^#/,                      // Hashtags
  /^@/,                      // Mentions at-signs
  /^\$\d+/,                  // Prices
  /^\d+%$/,                  // Percentages
  /^\d+(?:st|nd|rd|th)$/,    // Ordinals
  /^[A-Z]\d+/,               // Room numbers like B4, etc.
  /@/,                       // Contains @ (email addresses)
  /\//,                      // Contains / (URL fragments, paths)
  /^x\d+$/i,                 // Extension numbers like x123
  /^\d+&#/,                  // HTML entities
  /^M\/.*\/F$/,              // Date ranges like M/W/F
  /^[MTWFS][a-z]?\/[MTWFS]/, // Date ranges like Tu/W/Th
  /^[A-Z][a-z]+\'s$/,        // Possessives with capital letter
  /^[A-Z][a-z]+’$/,          // Possessives with capital letter
  /\.(html|htm|php|asp|aspx|jsp|pdf|doc|docx|xls|xlsx|txt)$/i,  // File extensions
];

// Extract words from markdown while skipping syntax
function extractWords(markdown) {
  const words = [];
  let inCodeBlock = false;
  let inInlineCode = false;
  let inLink = false;
  let inHtml = false;

  const lines = markdown.split('\n');

  for (let lineNum = 0; lineNum < lines.length; lineNum++) {
    const line = lines[lineNum];

    // Check for code blocks
    if (line.trim().startsWith('```') || line.trim().startsWith('~~~')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }

    if (inCodeBlock) continue;

    // Skip HTML comments
    if (line.trim().startsWith('<!--')) {
      inHtml = true;
    }
    if (inHtml) {
      if (line.includes('-->')) {
        inHtml = false;
      }
      continue;
    }

    // Skip certain markdown lines
    if (line.trim().startsWith('|')) continue; // Table rows
    if (line.trim().match(/^[#]+\s/)) {
      // Process heading but skip the # symbols
      const heading = line.replace(/^[#]+\s+/, '');
      processLine(heading, lineNum + 1);
      continue;
    }

    processLine(line, lineNum + 1);
  }

  function processLine(text, lineNum) {
    // Remove inline code
    text = text.replace(/`[^`]+`/g, ' ');

    // Remove bare URLs (http://, https://, ftp://, etc.)
    text = text.replace(/\b(?:https?|ftp|file):\/\/[^\s]+/gi, ' ');

    // Remove www. URLs
    text = text.replace(/\bwww\.[^\s]+/gi, ' ');

    // Remove email addresses
    text = text.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, ' ');

    // Remove domain-looking patterns (something.org, subdomain.something.com, etc.)
    // Also captures paths after domains (e.g., example.com/page.html)
    // Handles domains with dashes (e.g., my-domain.com)
    text = text.replace(/\b[a-z0-9-]+(\.[a-z0-9-]+)*\.(org|com|gov|edu|net|io|co|uk|us|ca|au|church|info|biz|guide)([^\s]*)/gi, ' ');

    // Remove markdown links but keep the link text
    text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

    // Remove HTML tags
    text = text.replace(/<[^>]+>/g, ' ');

    // Remove markdown formatting
    text = text.replace(/[*_~]/g, '');

    // Split into words
    const lineWords = text.split(/[\s,;:.()\[\]{}"“”!?¡¿«»—–-]+/);

    for (const word of lineWords) {
      if (word.length === 0) continue;

      // Clean up word
      const cleaned = word.replace(/^['"‘“]|['’"”]$/g, '');
      if (cleaned.length === 0) continue;

      words.push({ word: cleaned, line: lineNum });
    }
  }

  return words;
}

// Check if a word should be skipped
function shouldSkip(word) {
  // Skip if in whitelist (case-insensitive)
  if (WHITELIST.has(word) || WHITELIST.has(word.toLowerCase()) || WHITELIST.has(word.toUpperCase())) {
    return true;
  }

  // Skip if matches any skip pattern
  for (const pattern of SKIP_PATTERNS) {
    if (pattern.test(word)) {
      return true;
    }
  }

  // Skip possessives - check base word
  if (word.endsWith("'s") || word.endsWith("’s")) {
    const baseWord = word.slice(0, -2);
    return shouldSkip(baseWord);
  }
  if (word.endsWith("'") || word.endsWith("’")) {
    const baseWord = word.slice(0, -1);
    return shouldSkip(baseWord);
  }

  // Skip plurals - check singular
  if (word.endsWith('s') && word.length > 2) {
    const singular = word.slice(0, -1);
    if (WHITELIST.has(singular) || WHITELIST.has(singular.toLowerCase())) {
      return true;
    }
  }

  return false;
}

// Use aspell to check if words are misspelled
// Returns a Set of misspelled words
function checkWithAspell(words, lang = 'en_US') {
  if (words.length === 0) return new Set();

  // Create unique list of words to check
  const uniqueWords = [...new Set(words)];

  // Join words with newlines for aspell input
  const input = uniqueWords.join('\n');

  // Run aspell in list mode: it outputs one word per line for unrecognized words
  const result = spawnSync('aspell', [`--lang=${lang}`, '--encoding=utf-8', 'list'], {
    input: input,
    encoding: 'utf8'
  });

  if (result.error) {
    console.error('Error running aspell:', result.error.message);
    console.error('Make sure aspell is installed: sudo apt-get install aspell aspell-en');
    process.exit(2);
  }
  if (result.status !== 0) {
    console.error(`Error running aspell (--lang=${lang}):`, result.stderr.trim());
    process.exit(2);
  }

  // Parse aspell output - it returns misspelled words, one per line
  const misspelled = new Set(
    result.stdout
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 0)
  );

  return misspelled;
}

// Is an aspell dictionary for this language installed?
function hasAspellDictionary(lang) {
  const result = spawnSync('aspell', [`--lang=${lang}`, '--encoding=utf-8', 'list'], {
    input: 'hola\n',
    encoding: 'utf8'
  });
  return !result.error && result.status === 0;
}

// Main function
// lang: 'en' or 'es'. Spanish pages keep many English names of agencies,
// programs, and places, so on Spanish pages a word is reported only if
// neither the Spanish nor the English dictionary knows it.
function checkSpelling(filePath, lang = 'en') {
  console.log(`\nChecking ${filePath}...`);

  const content = fs.readFileSync(filePath, 'utf8');
  const words = extractWords(content);

  // First pass: filter by whitelist and skip patterns
  // Keep track of word -> line numbers mapping
  const wordsToCheck = new Map(); // word -> array of line numbers
  const candidateWords = []; // unique words to send to aspell

  for (const { word, line } of words) {
    if (shouldSkip(word) || (lang === 'es' && shouldSkipSpanish(word))) continue;

    if (!wordsToCheck.has(word)) {
      wordsToCheck.set(word, []);
      candidateWords.push(word);
    }
    wordsToCheck.get(word).push(line);
  }

  if (candidateWords.length === 0) {
    console.log('  ✓ No words to check (all whitelisted or skipped)');
    return 0;
  }

  // Second pass: check with aspell
  let misspelled = checkWithAspell(candidateWords, lang === 'es' ? 'es' : 'en_US');
  if (lang === 'es' && misspelled.size > 0) {
    // Keep only words that are not English either
    misspelled = checkWithAspell([...misspelled], 'en_US');
  }

  // Filter to only words that aspell thinks are misspelled
  const suspiciousWords = new Map();
  for (const [word, lines] of wordsToCheck.entries()) {
    if (misspelled.has(word)) {
      suspiciousWords.set(word, lines);
    }
  }

  if (suspiciousWords.size === 0) {
    console.log('  ✓ No misspelled words found');
    return 0;
  }

  console.log(`  Found ${suspiciousWords.size} potentially misspelled word(s):\n`);

  // Sort by frequency
  const sorted = Array.from(suspiciousWords.entries())
    .sort((a, b) => b[1].length - a[1].length);

  for (const [word, lines] of sorted) {
    const uniqueLines = [...new Set(lines)].sort((a, b) => a - b);
    const lineList = uniqueLines.length > 5
      ? `${uniqueLines.slice(0, 5).join(', ')}... (${uniqueLines.length} total)`
      : uniqueLines.join(', ');
    console.log(`  • "${word}" (${lines.length}x) on line(s): ${lineList}`);
  }

  return suspiciousWords.size;
}

// Usage: node spell-check.cjs [--require-spanish] [file ...]
// With no files, checks all English and Spanish content files.
// Files whose names end in _es.md are checked as Spanish.
// --require-spanish: fail (instead of skipping the Spanish files) if the
//   Spanish aspell dictionary is not installed (used in CI).
// Exit status: 0 = no issues, 1 = possible misspellings, 2 = aspell error.
const args = process.argv.slice(2);
const requireSpanish = args.includes('--require-spanish');
const fileArgs = args.filter(a => !a.startsWith('--'));
const files = fileArgs.length > 0 ? fileArgs : [
  'Directory.md', 'Resource guide.md', 'About.md',
  'Directory_es.md', 'Resource guide_es.md', 'About_es.md',
];
const isSpanish = file => /_es\.md$/i.test(file);

let spanishAvailable = true;
if (files.some(isSpanish) && !hasAspellDictionary('es')) {
  spanishAvailable = false;
  const msg = 'The Spanish aspell dictionary is not installed (sudo apt-get install aspell-es).';
  if (requireSpanish) {
    console.error(`Error: ${msg}`);
    process.exit(2);
  }
  console.log(`\nWarning: ${msg}\nSkipping the Spanish files.`);
}

let totalIssues = 0;

for (const file of files) {
  const filePath = path.isAbsolute(file) ? file : path.join(__dirname, file);
  if (isSpanish(file) && !spanishAvailable) continue;
  if (fs.existsSync(filePath)) {
    totalIssues += checkSpelling(filePath, isSpanish(file) ? 'es' : 'en');
  } else {
    console.log(`\nWarning: ${file} not found`);
  }
}

console.log(`\n${'='.repeat(60)}`);
console.log(`Total potentially misspelled words: ${totalIssues}`);
console.log(`\nNote: Using aspell for spell checking with custom whitelist.`);
console.log(`Add domain-specific terms to the WHITELIST (or, for Spanish-only`);
console.log(`terms, SPANISH_WHITELIST) in spell-check.cjs`);

process.exit(totalIssues > 0 ? 1 : 0);
