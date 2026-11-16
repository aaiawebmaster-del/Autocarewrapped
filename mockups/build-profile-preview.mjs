#!/usr/bin/env node
/**
 * Builds the local mockup pages from "Save Page As" exports of my.autocare.org:
 *   - mockups/my-autocare-profile.html  ← My Auto Care Profile.html
 *   - mockups/drive.html                ← My Report.html (the /drive page that hosts embed.js)
 *
 * Usage: node mockups/build-profile-preview.mjs [profile.html] [report.html]
 *
 * Local design mockup only — mockups/ is not part of `vite build`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const downloads = path.join(homedir(), 'Downloads');
const profileSource = process.argv[2] ?? path.join(downloads, 'My Auto Care Profile.html');
const reportSource = process.argv[3] ?? path.join(downloads, 'My Report.html');

const ORIGIN = 'https://my.autocare.org';
const RECORD_NUMBER = '9999999';
const INDIVIDUAL_ID = 'main_content_Pnl2acfc2e5a1eb4ae2bf3bed74aed0a0e6_ctlIndividual';
const OPEN_BALANCES_START = `<div id="${INDIVIDUAL_ID}_divOpenBalances"`;
const MEMBERSHIPS_START = `<div id="${INDIVIDUAL_ID}_divMemberships"`;

function sanitize(html) {
  // Drop every script (tracking, Intercom JWT, ASP.NET postback runtime, live embed.js); the mockup is static.
  html = html.replace(/<script\b[\s\S]*?<\/script>/gi, '');
  html = html.replace(/<noscript\b[\s\S]*?<\/noscript>/gi, '');

  // Server state and encrypted session tokens.
  html = html.replace(/<div class="aspNetHidden">[\s\S]*?<\/div>/gi, '');
  html = html.replace(/<input type="hidden"[^>]*\/>/gi, '');
  html = html.replace(/<span[^>]*class="lbl(?:Profile|Membership)Balance"[^>]*>[\s\S]*?<\/span>/gi, '');

  // Neutralize postbacks and inline handlers that depend on the removed runtime.
  html = html.replace(/\s(?:onclick|onchange|onsubmit)="[^"]*"/gi, '');
  html = html.replace(/href="javascript:[^"]*"/gi, 'href="#"');
  html = html.replace(/<form method="post" action="[^"]*"/i, '<form method="get" action="#"');

  // Activity log embeds the full verification email, including a live SSO link.
  html = html.replace(/(>Verification Email)[\s\S]*?(<\/span>)/g, '$1$2');

  // The live inline @font-face ends its src list with a comma, which Vite's PostCSS rejects.
  html = html.replace(/(format\("truetype"\)),(\s*font-weight)/g, '$1;$2');

  // Root-relative assets resolve against the live site.
  html = html.replace(/(href|src)="\/(?!\/)/gi, `$1="${ORIGIN}/`);
  html = html.replace(/url\("\/(?!\/)/gi, `url("${ORIGIN}/`);
  return html;
}

function withMockupChrome(html, { title, ribbon, stylesheets = [] }) {
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`);
  const links = ['/mockups/profile-mockup.css', ...stylesheets]
    .map((href) => `<link rel="stylesheet" href="${href}" />`)
    .join('\n');
  html = html.replace(
    /<\/head>/i,
    `<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/5.15.4/css/all.min.css" />
${links}
</head>`,
  );
  return html.replace(
    /(<body\b[^>]*>)/i,
    `$1
<div class="acw-mockup-ribbon" role="note">${ribbon}</div>`,
  );
}

function withModule(page, src) {
  return page.replace(/<\/body>/i, `<script type="module" src="${src}"></script>\n</body>`);
}

function replaceBetween(html, startMarker, endMarker, replacement) {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker, start);
  if (start === -1 || end === -1) {
    throw new Error(`Could not find ${startMarker} … ${endMarker}`);
  }
  return html.slice(0, start) + replacement + html.slice(end);
}

// ── Profile page ────────────────────────────────────────────────────────────────
let profile = sanitize(readFileSync(profileSource, 'utf8'));

// Demo persona: show the fictional Demo Company as the user's organization.
profile = profile.replace(
  /(_rptOrg_ctl00_lblOrgs">)Auto Care Association(<\/span>)/,
  '$1Demo Company$2',
);

// Complete Your Profile takes the "Pay Open Balances" slot above Memberships.
profile = replaceBetween(
  profile,
  OPEN_BALANCES_START,
  MEMBERSHIPS_START,
  `<div id="acw-profile-completion" class="portlet acw-portlet acw-completion acw-completion--sidebar"></div>

                        `,
);

profile = withMockupChrome(profile, {
  title: 'My Auto Care Profile (mockup)',
  ribbon: 'Design mockup &middot; not live &middot; Demo Company data',
  stylesheets: ['/mockups/profile-theme.css'],
});

const profileTarget = path.join(here, 'my-autocare-profile.html');
writeFileSync(profileTarget, withModule(profile, '/mockups/profile-mockup.js'));
console.log(`Wrote ${path.relative(process.cwd(), profileTarget)}`);

// ── My Report (/drive) page ─────────────────────────────────────────────────────
let report = sanitize(readFileSync(reportSource, 'utf8'));

// The Query Content list feeds embed.js the org record number; point it at Demo Company.
report = report.replace(
  /(<li class="list-result">\s*)\d{5,9}/g,
  `$1${RECORD_NUMBER}`,
);

if (!report.includes('<div id="autocare-wrapped"></div>')) {
  throw new Error('Could not find the #autocare-wrapped embed mount in the report page.');
}

report = withMockupChrome(report, {
  title: 'My Report (mockup)',
  ribbon:
    'Design mockup &middot; not live &middot; <a href="/mockups/my-autocare-profile.html">Back to profile</a>',
});

const driveTarget = path.join(here, 'drive.html');
writeFileSync(driveTarget, withModule(report, '/mockups/drive-mockup.js'));
console.log(`Wrote ${path.relative(process.cwd(), driveTarget)}`);
