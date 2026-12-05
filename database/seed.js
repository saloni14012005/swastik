'use strict';

/**
 * Development seed script — `npm run db:seed`
 *
 * Creates ONLY development data:
 *   - one admin account from SEED_ADMIN_* environment variables
 *   - demo clients (documented in the README, development password only)
 *   - sample projects / bookings / appointments / updates / designs /
 *     documents / feedback / queries / notifications — but ONLY when the
 *     table is empty, so running the seed never overwrites real records.
 *
 * No production credentials are stored in this file: everything sensitive
 * comes from .env.
 */

const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { pool, query, execute, get } = require('../config/database');
const authService = require('../services/authService');

const DEV_PASSWORD = process.env.SEED_CLIENT_PASSWORD || 'Swastik@123';
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || 'admin@example.com';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'Swastik@123';
const ADMIN_NAME = process.env.SEED_ADMIN_NAME || 'Swastik Administrator';

const ROOT = path.join(__dirname, '..');

async function count(table) {
  // Table names here come from a fixed list inside this file (never user
  // input), so plain interpolation is safe — and PostgreSQL rejects
  // MySQL's backtick quoting.
  const row = await get(`SELECT COUNT(*) AS c FROM ${table}`);
  return Number(row.c);
}

async function upsertUser({ name, email, phone, role, password, address, city, state }) {
  const existing = await get('SELECT id, role, password_hash FROM users WHERE LOWER(email) = LOWER(?)', [email]);
  if (existing) {
    // Dev seed accounts must always match the documented development credentials,
    // otherwise a DB created with an older password stops working.
    const passwordOk = password ? await authService.verifyPassword(password, existing.password_hash) : true;
    if (existing.role !== role || !passwordOk) {
      await execute('UPDATE users SET role = ?, password_hash = ? WHERE id = ?', [
        role,
        passwordOk ? existing.password_hash : await authService.hashPassword(password),
        existing.id
      ]);
      console.log(`  ~ ${email} ${existing.role !== role ? `role -> ${role}` : 'password reset to seed value'}`);
    }
    return existing.id;
  }
  const hash = await authService.hashPassword(password);
  const result = await execute(
    'INSERT INTO users (name, email, phone, password_hash, role, address, city, state, is_active) VALUES (?,?,?,?,?,?,?,?,1)',
    [name, email, phone || null, hash, role, address || null, city || null, state || null]
  );
  console.log(`  + ${role} ${email}`);
  return result.insertId;
}

/* --------------------------------------------------------------------------
 * Demo project content (only inserted into EMPTY tables)
 * ------------------------------------------------------------------------ */
async function seedProjects(adminId, clientA, clientB) {
  if ((await count('projects')) > 0) return;

  const rows = [
    {
      client_id: clientA,
      project_name: 'Villa Nirvana',
      project_type: 'Residential',
      location: '[PROJECT LOCATION]',
      architect: 'Ar. [Architect Name]',
      start_date: '2026-01-12',
      expected_completion: '2026-11-30',
      status: 'Interior',
      progress: 80,
      budget: '[BUDGET]',
      description:
        'A three-bedroom private villa organised around a central courtyard, with deep overhangs, cross ventilation and a restrained material palette.',
      cover_image: '/images/project-1.svg'
    },
    {
      client_id: clientA,
      project_name: 'The Serene Courtyard',
      project_type: 'Residential',
      location: '[PROJECT LOCATION]',
      architect: 'Ar. [Architect Name]',
      start_date: '2025-03-02',
      expected_completion: '2026-02-20',
      status: 'Completed',
      progress: 100,
      description:
        'A compact family home re-planned around a planted courtyard that brings daylight deep into the plan.',
      cover_image: '/images/project-2.svg'
    },
    {
      client_id: clientB,
      project_name: 'Zenith Corporate Hub',
      project_type: 'Commercial',
      location: '[PROJECT LOCATION]',
      architect: 'Ar. [Architect Name]',
      start_date: '2025-09-15',
      expected_completion: '2027-04-10',
      status: 'Construction',
      progress: 55,
      budget: '[BUDGET]',
      description:
        'A twelve-storey workplace with a stepped podium, shaded façade and flexible floor plates for future tenants.',
      cover_image: '/images/project-3.svg'
    },
    {
      client_id: clientB,
      project_name: 'Aura Sky Penthouse',
      project_type: 'Interior',
      location: '[PROJECT LOCATION]',
      architect: 'Ar. [Architect Name]',
      start_date: '2026-05-04',
      expected_completion: '2026-12-18',
      status: 'Design',
      progress: 40,
      description:
        'Full interior architecture for a duplex penthouse: bespoke joinery, layered lighting and a quiet material language.',
      cover_image: '/images/project-4.svg'
    },
    {
      client_id: null,
      project_name: 'Heritage Haven Restoration',
      project_type: 'Renovation',
      location: '[PROJECT LOCATION]',
      architect: 'Ar. [Architect Name]',
      start_date: '2026-08-01',
      expected_completion: '2027-09-01',
      status: 'Planning',
      progress: 20,
      description:
        'Conservation-led restoration of a masonry residence, stabilising the structure before sympathetic upgrades.',
      cover_image: '/images/project-5.svg'
    }
  ];

  for (const p of rows) {
    await execute(
      `INSERT INTO projects (client_id, project_name, project_type, location, architect, start_date,
        expected_completion, status, progress, budget, description, cover_image)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        p.client_id, p.project_name, p.project_type, p.location, p.architect, p.start_date,
        p.expected_completion, p.status, p.progress, p.budget, p.description, p.cover_image
      ]
    );
  }
  console.log('  + 5 sample projects');
}

async function seedBookings(clientA, clientB) {
  if ((await count('bookings')) > 0) return;
  const rows = [
    {
      client_id: clientA,
      project_type: 'Residential',
      project_location: '[PROJECT LOCATION]',
      preferred_date: isoOffset(6),
      preferred_time: '10:30',
      budget: '[BUDGET RANGE]',
      description: 'New three-bedroom home for a family of four.',
      status: 'Confirmed'
    },
    {
      client_id: clientB,
      project_type: 'Commercial',
      project_location: '[PROJECT LOCATION]',
      preferred_date: isoOffset(11),
      preferred_time: '15:00',
      budget: '[BUDGET RANGE]',
      description: 'Office fit-out across two floors.',
      status: 'Pending'
    },
    {
      client_id: clientA,
      project_type: 'Renovation',
      project_location: '[PROJECT LOCATION]',
      preferred_date: isoOffset(-4),
      preferred_time: '12:00',
      budget: '[BUDGET RANGE]',
      description: 'Kitchen and living area renovation.',
      status: 'Completed'
    }
  ];
  for (const b of rows) {
    await execute(
      `INSERT INTO bookings (client_id, project_type, project_location, preferred_date, preferred_time,
        budget, description, status) VALUES (?,?,?,?,?,?,?,?)`,
      [b.client_id, b.project_type, b.project_location, b.preferred_date, b.preferred_time, b.budget, b.description, b.status]
    );
  }
  console.log('  + 3 sample bookings');
}

async function seedAppointments(clientA, clientB) {
  if ((await count('appointments')) > 0) return;
  const rows = [
    {
      client_id: clientA,
      date: isoOffset(3),
      time: '11:00',
      purpose: 'Design review — Villa Nirvana',
      meeting_type: 'In-Person (Office)',
      status: 'Confirmed'
    },
    {
      client_id: clientB,
      date: isoOffset(8),
      time: '16:30',
      purpose: 'Concept presentation — Zenith Corporate Hub',
      meeting_type: 'Video Call',
      status: 'Pending'
    },
    {
      client_id: clientA,
      date: isoOffset(-7),
      time: '10:00',
      purpose: 'Handover discussion',
      meeting_type: 'In-Person (Office)',
      status: 'Completed'
    }
  ];
  for (const a of rows) {
    await execute(
      'INSERT INTO appointments (client_id, date, time, purpose, meeting_type, status) VALUES (?,?,?,?,?,?)',
      [a.client_id, a.date, a.time, a.purpose, a.meeting_type, a.status]
    );
  }
  console.log('  + 3 sample appointments');
}

async function seedUpdates() {
  if ((await count('project_updates')) > 0) return;
  const rows = [
    {
      project_id: 1,
      title: 'Interior work in progress',
      description: 'Joinery fabrication has started on site; wall finishes are scheduled for next week.',
      progress: 80,
      status: 'Interior'
    },
    {
      project_id: 1,
      title: 'Structural frame complete',
      description: ' RCC frame, slab casting and roof waterproofing completed and verified.',
      progress: 60,
      status: 'Construction'
    },
    {
      project_id: 3,
      title: 'Podium slab cast',
      description: 'Podium level slab poured and cured; façade mock-up under review.',
      progress: 55,
      status: 'Construction'
    },
    {
      project_id: 4,
      title: 'Design development sign-off',
      description: 'Floor plans and furniture layout issued for client approval.',
      progress: 40,
      status: 'Design'
    }
  ];
  for (const u of rows) {
    await execute(
      'INSERT INTO project_updates (project_id, title, description, progress, status) VALUES (?,?,?,?,?)',
      [u.project_id, u.title, u.description, u.progress, u.status]
    );
  }
  console.log('  + 4 sample project updates');
}

async function seedDesigns() {
  if ((await count('designs')) > 0) return;
  const rows = [
    ['Ground floor architectural master layout', 'Issued for construction — revision 4.', 'floor-plan.svg', 'Floor Plan'],
    ['Living & dining 3D photoreal render', 'Material and lighting study.', 'render-3d.svg', '3D Render'],
    ['South & west façade elevation details', 'Elevation drawings with shading details.', 'elevation.svg', 'Architectural Drawing'],
    ['Podium circulation schematic', 'Commercial tower podium flow diagram.', 'commercial-plan.svg', 'Floor Plan']
  ];
  const projects = [1, 1, 1, 3];
  fs.mkdirSync(path.join(ROOT, 'uploads', 'designs'), { recursive: true });
  for (let i = 0; i < rows.length; i += 1) {
    const [title, description, fileName, file_type] = rows[i];
    // Design files are PROTECTED: they live in uploads/ and are only readable
    // through /api/designs/:id/file (never served statically).
    copyDesignArtwork(fileName);
    await execute(
      'INSERT INTO designs (project_id, title, description, file_path, file_type, file_size) VALUES (?,?,?,?,?,?)',
      [projects[i], title, description, `/uploads/designs/${fileName}`, file_type, '1.2 MB']
    );
  }
  console.log('  + 4 sample designs');
}

/** Copy a generated design artwork from public/images into uploads/designs. */
function copyDesignArtwork(fileName) {
  const src = path.join(ROOT, 'public', 'images', 'designs', fileName);
  const dest = path.join(ROOT, 'uploads', 'designs', fileName);
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (!fs.existsSync(dest)) fs.copyFileSync(src, dest);
}

async function seedDocuments() {
  if ((await count('documents')) > 0) return;
  const items = [
    ['Bill of quantities & milestone schedule', 'Scope, costs and milestone breakdown.', 'boq-schedule.pdf'],
    ['Structural stability report', 'Structural calculations and soil findings.', 'structural-report.pdf'],
    ['Municipal plan approval', 'Authority approval documents.', 'plan-approval.pdf']
  ];
  const projects = [1, 1, 3];
  for (let i = 0; i < items.length; i += 1) {
    const [title, description, fileName] = items[i];
    const rel = `/uploads/documents/${fileName}`;
    ensureSamplePdf(path.join(ROOT, 'uploads', 'documents', fileName), title);
    await execute(
      'INSERT INTO documents (project_id, title, description, file_path, file_type, file_size) VALUES (?,?,?,?,?,?)',
      [projects[i], title, description, rel, 'PDF', '0.1 MB']
    );
  }
  console.log('  + 3 sample documents (with generated placeholder PDFs)');
}

async function seedFeedback(clientA, clientB) {
  if ((await count('feedback')) > 0) return;
  const rows = [
    [clientA, 1, 5, 'The design process was clear at every stage and the drawings were always well organised.', 'Reviewed'],
    [clientB, 3, 4, 'Regular progress updates made it easy to follow the site work.', 'Reviewed'],
    [clientA, 2, 5, 'Communication and handover documentation were thorough.', 'Published']
  ];
  for (const [client_id, project_id, rating, message, status] of rows) {
    await execute(
      'INSERT INTO feedback (client_id, project_id, rating, message, status) VALUES (?,?,?,?,?)',
      [client_id, project_id, rating, message, status]
    );
  }
  console.log('  + 3 sample feedback entries');
}

async function seedQueries(clientA, clientB) {
  if ((await count('queries')) > 0) return;
  const rows = [
    [clientA, 'Approval timeline', 'Could you confirm the expected timeline for the municipal approval?', 'In Progress', null],
    [clientB, 'Façade material options', 'Please share alternatives for the façade cladding material.', 'New', null],
    [clientA, 'Handover checklist', 'Requesting the final handover checklist for the completed project.', 'Resolved', 'Shared the checklist with the client on the project documents page.']
  ];
  for (const [client_id, subject, message, status, response] of rows) {
    await execute(
      'INSERT INTO queries (client_id, subject, message, status, admin_response, responded_at) VALUES (?,?,?,?,?,?)',
      [client_id, subject, message, status, response, response ? new Date() : null]
    );
  }
  console.log('  + 3 sample queries');
}

async function seedNotifications(adminId, clientA, clientB) {
  if ((await count('notifications')) > 0) return;
  const rows = [
    [clientA, 'Booking confirmed', 'Your design consultation has been confirmed.', 'booking', '/client/bookings', 1],
    [clientA, 'New project update', 'Villa Nirvana — interior work in progress.', 'update', '/client/projects', 0],
    [clientB, 'Document uploaded', 'A new document is available for Zenith Corporate Hub.', 'document', '/client/documents', 0],
    [adminId, 'New booking received', 'A new consultation request was submitted.', 'booking', '/admin/bookings', 0],
    [adminId, 'New query', 'A client raised a new query.', 'query', '/admin/queries', 0]
  ];
  for (const [user_id, title, message, type, link, is_read] of rows) {
    await execute(
      'INSERT INTO notifications (user_id, title, message, type, link, is_read) VALUES (?,?,?,?,?,?)',
      [user_id, title, message, type, link, is_read]
    );
  }
  console.log('  + 5 sample notifications');
}

/* ---------------------------------------------------------------- helpers */
function isoOffset(days) {
  const d = new Date(Date.now() + days * 86400000);
  return d.toISOString().slice(0, 10);
}

/** Write a tiny, valid single-page PDF (used for demo downloads). */
function ensureSamplePdf(filePath, title) {
  if (fs.existsSync(filePath)) return;
  const safe = String(title).replace(/[()\\]/g, '');
  const stream = `BT /F1 18 Tf 60 760 Td (${safe}) Tj ET\nBT /F1 11 Tf 60 730 Td (Swastik Architects - development placeholder document.) Tj ET\n`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((obj, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((o) => {
    pdf += `${String(o).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  fs.writeFileSync(filePath, pdf, 'latin1');
}

/**
 * Development rows may reference demo files from an earlier session that no
 * longer exist on disk. Repair rules (never destructive, only re-pointing to
 * files that really exist):
 *   - documents  → generate the placeholder PDF the row expects
 *   - images     → an equivalent placeholder SVG under /images
 *   - any '/public/...' URL produced by an older script → rewritten to the
 *     correct public URL
 */
async function reconcileStoredFiles() {
  /* documents: make sure the referenced PDF actually exists ------------- */
  const docs = await query('SELECT id, title, file_path FROM documents');
  for (const doc of docs) {
    if (!doc.file_path) continue;
    const rel = String(doc.file_path).replace(/^\/+/, '');
    const abs = path.join(ROOT, rel);
    if (!abs.includes(`uploads${path.sep}documents`)) {
      // wrong kind of file stored for a document: point it at a generated PDF
      const fileName = `sample-${String(doc.id)}.pdf`;
      ensureSamplePdf(path.join(ROOT, 'uploads', 'documents', fileName), doc.title);
      await execute('UPDATE documents SET file_path = ?, file_type = ? WHERE id = ?', [
        `/uploads/documents/${fileName}`,
        'PDF',
        doc.id
      ]);
      console.log(`  ~ documents#${doc.id} file_path -> /uploads/documents/${fileName}`);
      continue;
    }
    if (!fs.existsSync(abs)) {
      ensureSamplePdf(abs, doc.title);
      console.log(`  + generated placeholder ${rel}`);
    }
  }

  /* designs: file_path must live inside uploads/designs (protected) ------- */
  const designArtwork = ['floor-plan.svg', 'render-3d.svg', 'elevation.svg', 'commercial-plan.svg'];
  const designs = await query('SELECT id, file_path FROM designs ORDER BY id');
  fs.mkdirSync(path.join(ROOT, 'uploads', 'designs'), { recursive: true });
  for (const row of designs) {
    const stored = String(row.file_path || '').replace(/\\/g, '/');
    if (stored.startsWith('/uploads/designs/') && fs.existsSync(path.join(ROOT, stored.replace(/^\/+/, '')))) {
      continue;
    }
    // Re-point legacy/public design rows at a protected copy of the artwork.
    const wanted = designArtwork.includes(path.basename(stored))
      ? path.basename(stored)
      : designArtwork[(row.id - 1) % designArtwork.length];
    copyDesignArtwork(wanted);
    await execute('UPDATE designs SET file_path = ? WHERE id = ?', [`/uploads/designs/${wanted}`, row.id]);
    console.log(`  ~ designs#${row.id} file_path -> /uploads/designs/${wanted}`);
  }

  /* images: project covers, update images -------------------------------- */
  const imageJobs = [
    {
      table: 'projects',
      column: 'cover_image',
      fallbacks: (id) => [`/images/project-${((id - 1) % 6) + 1}.svg`]
    },
    {
      table: 'project_updates',
      column: 'image',
      fallbacks: (id) => [`/images/project-${((id - 1) % 6) + 1}.svg`]
    }
  ];

  for (const job of imageJobs) {
    const rows = await query(`SELECT id, ${job.column} AS p FROM ${job.table}`);
    for (const row of rows) {
      if (!row.p) continue;
      const rel = String(row.p).replace(/^\/+/, '');
      const abs = path.join(ROOT, rel);
      const sameName = abs.replace(/\.[a-z0-9]+$/i, '.svg');
      const fallbackAbs = job
        .fallbacks(row.id)
        .map((u) => path.join(ROOT, 'public', u.replace(/^\/+/, '')));
      const candidates = job.preferSameName === false
        ? [...fallbackAbs, sameName]
        : [sameName, ...fallbackAbs];
      const found = candidates.find((f) => fs.existsSync(f));
      if (!found) continue;

      // Public URL: relative to /public when possible, otherwise project root.
      let url;
      const publicRel = path.relative(path.join(ROOT, 'public'), found);
      url = publicRel && !publicRel.startsWith('..')
        ? '/' + publicRel.replace(/\\/g, '/')
        : '/' + path.relative(ROOT, found).replace(/\\/g, '/');

      if (url !== row.p) {
        await execute(`UPDATE ${job.table} SET ${job.column} = ? WHERE id = ?`, [url, row.id]);
        console.log(`  ~ ${job.table}#${row.id} ${job.column} -> ${url}`);
      }
    }
  }
}

/* ------------------------------------------------------------------- main */
async function main() {
  console.log('[seed] starting development seed…');

  // In production (Render) the seed only creates the administrator account:
  // demo clients and sample content stay development-only unless
  // SEED_DEMO=true is set explicitly.
  const wantDemo = process.env.SEED_DEMO
    ? process.env.SEED_DEMO !== 'false' && process.env.SEED_DEMO !== '0'
    : process.env.NODE_ENV !== 'production';

  const adminId = await upsertUser({
    name: ADMIN_NAME,
    email: ADMIN_EMAIL,
    phone: null,
    role: 'admin',
    password: ADMIN_PASSWORD
  });

  if (!wantDemo) {
    console.log('[seed] production seed — demo content skipped (SEED_DEMO=true overrides).');
    console.log('[seed] done.');
    console.log(`[seed] admin login: ${ADMIN_EMAIL}`);
    await pool.end();
    return;
  }

  const clientA = await upsertUser({
    name: 'Kavita Patel',
    email: 'client@swastikarchitects.com',
    phone: '[PHONE NUMBER]',
    role: 'client',
    password: DEV_PASSWORD,
    address: '[ADDRESS]',
    city: '[CITY]',
    state: '[STATE]'
  });

  const clientB = await upsertUser({
    name: 'Rohan Sharma',
    email: 'rohan@sharmagroup.in',
    phone: '[PHONE NUMBER]',
    role: 'client',
    password: DEV_PASSWORD,
    address: '[ADDRESS]',
    city: '[CITY]',
    state: '[STATE]'
  });

  console.log('[seed] demo content (only inserted when a table is empty):');
  await seedProjects(adminId, clientA, clientB);
  await seedBookings(clientA, clientB);
  await seedAppointments(clientA, clientB);
  await seedUpdates();
  await seedDesigns();
  await seedDocuments();
  await seedFeedback(clientA, clientB);
  await seedQueries(clientA, clientB);
  await seedNotifications(adminId, clientA, clientB);
  await reconcileStoredFiles();

  console.log('[seed] done.');
  console.log(`[seed] admin login: ${ADMIN_EMAIL}`);
  await pool.end();
}

main().catch((err) => {
  console.error('[seed] FAILED');
  console.error(err);
  process.exit(1);
});
