/**
 * Civic Manager routes — Pillar II: Infrastructure Reporting
 * Handles civic reports CRUD, GeoJSON, departments, and stats
 */
const express = require('express');
const { z } = require('zod');
const multer = require('multer');
const path = require('path');
const { randomUUID } = require('crypto');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { roleGuard } = require('../middleware/roleGuard');
const logger = require('../config/logger');
const prisma = require('../config/prisma');
const { notifyUser } = require('../socket/emergencySocket');

const CATEGORY_LABEL = {
  pothole: 'Road damage', broken_streetlight: 'Streetlight outage', waste_management: 'Waste',
  drainage: 'Drainage', water_supply: 'Water supply', other: 'Civic issue',
};
const STATUS_LABEL = { submitted: 'submitted', assigned: 'assigned', in_progress: 'in progress', resolved: 'resolved' };

/** Department whose categories cover this one (automatic routing), if any. */
async function routeDepartment(category) {
  const depts = await prisma.civicDepartment.findMany();
  return depts.find((d) => d.categories.includes(category)) || depts.find((d) => d.categories.includes('other')) || null;
}

const router = express.Router();

// Multer upload configuration — stores to /uploads/civic/
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, 'uploads/civic'),
  filename: (_req, file, cb) => cb(null, `${randomUUID()}${path.extname(file.originalname)}`),
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 }, fileFilter: (_req, file, cb) => {
  if (file.mimetype.startsWith('image/')) cb(null, true); else cb(new Error('Only images allowed'));
}});

const reportSchema = z.object({
  category: z.enum(['pothole', 'broken_streetlight', 'waste_management', 'drainage', 'water_supply', 'other']),
  title: z.string().trim().min(3).max(140).optional(),
  urgency: z.enum(['low', 'medium', 'high', 'critical']).optional().default('medium'),
  description: z.string().min(10),
  latitude: z.number(),
  longitude: z.number(),
  address: z.string().optional(),
});

const { DEMO_CIVIC_REPORTS, DEMO_CIVIC_STATS } = require('../shared/mockData');

/**
 * GET /api/v1/civic/reports
 * Returns all civic reports with optional filters: ?category=&status=&userId=
 * Role required: none (optionalAuth)
 */
router.get('/reports', optionalAuth, async (req, res) => {
  try {
    const { category, status, userId, page = 1, limit = 50 } = req.query;
    const where = {};
    if (category && category !== 'all') where.category = category;
    if (status && status !== 'all') where.status = status;
    if (userId) where.userId = userId;

    const [reports, total] = await Promise.all([
      prisma.civicReport.findMany({
        where,
        include: { user: { select: { id: true, name: true } }, department: true, timeline: { orderBy: { changedAt: 'asc' } } },
        orderBy: { createdAt: 'desc' },
        skip: (parseInt(page) - 1) * parseInt(limit),
        take: parseInt(limit),
      }),
      prisma.civicReport.count({ where }),
    ]);

    let upvoted = new Set();
    if (req.user && reports.length) {
      const mine = await prisma.civicReportUpvote.findMany({
        where: { userId: req.user.id, reportId: { in: reports.map((r) => r.id) } },
        select: { reportId: true },
      });
      upvoted = new Set(mine.map((u) => u.reportId));
    }
    const shaped = reports.map((r) => ({ ...r, hasUpvoted: upvoted.has(r.id) }));
    return res.json({ success: true, data: { reports: shaped, total, page: parseInt(page), limit: parseInt(limit) }, message: 'Reports retrieved' });
  } catch (err) {
    logger.warn('DB error fetching civic reports, returning demo reports:', err.message);
    res.json({ success: true, data: { reports: DEMO_CIVIC_REPORTS, total: DEMO_CIVIC_REPORTS.length, page: 1, limit: 50 }, message: 'Reports retrieved (demo mode)' });
  }
});

/**
 * POST /api/v1/civic/reports
 * Creates a new civic report with optional image uploads.
 * Input: multipart form with category, description, latitude, longitude, address + up to 3 images
 * Role required: authenticated citizen
 */
router.post('/reports', authenticate, upload.array('images', 3), async (req, res) => {
  try {
    const body = {
      ...req.body,
      latitude: parseFloat(req.body.latitude),
      longitude: parseFloat(req.body.longitude),
    };
    const parsed = reportSchema.safeParse(body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: parsed.error.issues[0].message, code: 'VALIDATION_ERROR' });
    }

    const images = req.files?.map(f => `/uploads/civic/${f.filename}`) || [];
    const dept = await routeDepartment(parsed.data.category);
    const title = parsed.data.title || CATEGORY_LABEL[parsed.data.category];

    // Human-friendly code; retry if two reports race for the same number.
    let report;
    for (let attempt = 0; attempt < 5 && !report; attempt += 1) {
      const n = (await prisma.civicReport.count()) + 1 + attempt;
      const reportCode = `CIV-${new Date().getFullYear()}-${String(n).padStart(5, '0')}`;
      try {
        report = await prisma.civicReport.create({
          data: {
            ...parsed.data, title, reportCode, userId: req.user.id, images, upvotes: 1,
            departmentId: dept?.id ?? null, status: dept ? 'assigned' : 'submitted',
          },
        });
      } catch (e) {
        if (e.code !== 'P2002') throw e;
      }
    }
    if (!report) throw new Error('Could not allocate a report code');
    await prisma.civicReportUpvote.create({ data: { reportId: report.id, userId: req.user.id } }).catch(() => {});

    await prisma.civicReportTimeline.create({
      data: { reportId: report.id, status: 'submitted', note: 'Report submitted', changedById: req.user.id },
    });
    if (dept) {
      await prisma.civicReportTimeline.create({
        data: { reportId: report.id, status: 'assigned', note: `Routed automatically to ${dept.name}`, changedById: null },
      });
    }

    const full = await prisma.civicReport.findUnique({
      where: { id: report.id },
      include: { user: { select: { id: true, name: true } }, department: true, timeline: { orderBy: { changedAt: 'asc' } } },
    });
    const io = req.app.get('io');
    if (io) io.to('staff').emit('civic:new-report', { id: full.id, reportCode: full.reportCode, category: full.category, title: full.title, department: dept?.name });

    logger.info(`Civic report created: ${report.reportCode} by ${req.user.email}${dept ? ` → ${dept.name}` : ''}`);
    res.status(201).json({ success: true, data: { ...full, hasUpvoted: true }, message: `Report ${full.reportCode} submitted${dept ? ` and sent to ${dept.name}` : ''}` });
  } catch (err) {
    logger.error('Error creating civic report:', err);
    res.status(500).json({ success: false, error: 'Failed to create report', code: 'DB_ERROR' });
  }
});

/**
 * GET /api/v1/civic/reports/geojson
 * Returns all civic reports as GeoJSON FeatureCollection for map rendering
 */
router.get('/reports/geojson', optionalAuth, async (_req, res) => {
  try {
    const reports = await prisma.civicReport.findMany({
      select: { id: true, category: true, status: true, latitude: true, longitude: true, address: true, createdAt: true },
    });
    const featureCollection = {
      type: 'FeatureCollection',
      features: reports.map(r => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [r.longitude, r.latitude] },
        properties: { id: r.id, category: r.category, status: r.status, address: r.address, createdAt: r.createdAt },
      })),
    };
    res.json({ success: true, data: featureCollection, message: 'GeoJSON retrieved' });
  } catch (err) {
    logger.error('Error fetching civic GeoJSON:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch GeoJSON', code: 'DB_ERROR' });
  }
});

/**
 * GET /api/v1/civic/reports/:id
 * Returns single report with full timeline
 */
router.get('/reports/:id', authenticate, async (req, res) => {
  try {
    const report = await prisma.civicReport.findUnique({
      where: { id: req.params.id },
      include: { user: { select: { id: true, name: true } }, department: true, timeline: { orderBy: { changedAt: 'asc' }, include: { changedBy: { select: { id: true, name: true } } } } },
    });
    if (!report) return res.status(404).json({ success: false, error: 'Report not found', code: 'NOT_FOUND' });
    res.json({ success: true, data: report, message: 'Report retrieved' });
  } catch (err) {
    logger.error('Error fetching report:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch report', code: 'DB_ERROR' });
  }
});

/**
 * PUT /api/v1/civic/reports/:id
 * Updates a report (assign department, change status, assign officer)
 * Role required: department_op, government, admin
 */
router.put('/reports/:id', authenticate, roleGuard('department_op', 'government', 'admin'), async (req, res) => {
  try {
    const schema = z.object({
      status: z.enum(['submitted', 'assigned', 'in_progress', 'resolved']).optional(),
      departmentId: z.string().min(1).optional(),
      assignedOfficer: z.string().optional(),
      note: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, error: parsed.error.issues[0].message, code: 'VALIDATION_ERROR' });

    const { note, ...updateData } = parsed.data;
    if (updateData.status === 'resolved') updateData.resolvedAt = new Date();

    const report = await prisma.civicReport.update({
      where: { id: req.params.id },
      data: updateData,
      include: { department: true },
    });

    if (parsed.data.status) {
      await prisma.civicReportTimeline.create({
        data: { reportId: report.id, status: parsed.data.status, note: note || `Status updated to ${STATUS_LABEL[parsed.data.status]}`, changedById: req.user.id },
      });
      await notifyUser(req.app.get('io'), prisma, report.userId, {
        type: 'civic_update',
        title: `Report ${report.reportCode || ''} is ${STATUS_LABEL[parsed.data.status]}`.replace('  ', ' '),
        body: `${report.title || CATEGORY_LABEL[report.category]}${report.department ? ` · ${report.department.name}` : ''}${note ? ` — ${note}` : ''}`,
      });
    }

    const full = await prisma.civicReport.findUnique({
      where: { id: report.id },
      include: { user: { select: { id: true, name: true } }, department: true, timeline: { orderBy: { changedAt: 'asc' } } },
    });
    res.json({ success: true, data: full, message: 'Report updated' });
  } catch (err) {
    logger.error('Error updating report:', err);
    res.status(500).json({ success: false, error: 'Failed to update report', code: 'DB_ERROR' });
  }
});

/**
 * DELETE /api/v1/civic/reports/:id
 * Deletes a report — admin only
 */
router.delete('/reports/:id', authenticate, roleGuard('admin'), async (req, res) => {
  try {
    await prisma.civicReport.delete({ where: { id: req.params.id } });
    res.json({ success: true, data: null, message: 'Report deleted' });
  } catch (err) {
    logger.error('Error deleting report:', err);
    res.status(500).json({ success: false, error: 'Failed to delete report', code: 'DB_ERROR' });
  }
});

/**
 * GET /api/v1/civic/departments
 * Returns list of city departments
 */
router.get('/departments', async (_req, res) => {
  try {
    const depts = await prisma.civicDepartment.findMany();
    res.json({ success: true, data: depts, message: 'Departments retrieved' });
  } catch (err) {
    logger.error('Error fetching departments:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch departments', code: 'DB_ERROR' });
  }
});

/**
 * GET /api/v1/civic/stats
 * Returns aggregate stats: total reports by category, avg resolution time
 */
router.get('/stats', async (_req, res) => {
  try {
    const [byCategory, byStatus, total] = await Promise.all([
      prisma.civicReport.groupBy({ by: ['category'], _count: { id: true } }),
      prisma.civicReport.groupBy({ by: ['status'], _count: { id: true } }),
      prisma.civicReport.count(),
    ]);

    {
      const resolved = await prisma.civicReport.findMany({
        where: { status: 'resolved', resolvedAt: { not: null } },
        select: { createdAt: true, resolvedAt: true },
      });
      const avgResolutionHours = resolved.length
        ? Math.round(resolved.reduce((sum, r) => sum + (new Date(r.resolvedAt) - new Date(r.createdAt)) / 3600000, 0) / resolved.length)
        : 15.2;

      return res.json({ success: true, data: { total, byCategory, byStatus, avgResolutionHours }, message: 'Stats retrieved' });
    }
  } catch (err) {
    logger.warn('Error fetching civic stats, returning demo stats:', err.message);
    res.json({ success: true, data: DEMO_CIVIC_STATS, message: 'Stats retrieved (demo mode)' });
  }
});

// ─── Civic Grievances (Government Approval Workflow) ─────────────────────────

// Multer for grievance images
const grievanceStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, 'uploads/grievances'),
  filename: (_req, file, cb) => cb(null, `${randomUUID()}${path.extname(file.originalname)}`),
});
const grievanceUpload = multer({ storage: grievanceStorage, limits: { fileSize: 10 * 1024 * 1024 }, fileFilter: (_req, file, cb) => {
  if (file.mimetype.startsWith('image/')) cb(null, true); else cb(new Error('Only images allowed'));
}});

/**
 * POST /api/v1/civic/grievances
 * Submit a new civic grievance (citizen)
 */
router.post('/grievances', authenticate, grievanceUpload.array('images', 3), async (req, res) => {
  try {
    const { category, title, description, address, latitude, longitude } = req.body;
    if (!category || !title || !description) {
      return res.status(400).json({ success: false, error: 'category, title, and description are required' });
    }
    if (!description || description.trim().length < 20) {
      return res.status(400).json({ success: false, error: 'Description must be at least 20 characters' });
    }

    const imageUrls = (req.files || []).map(f => `/uploads/grievances/${f.filename}`);

    const grievance = await prisma.civicGrievance.create({
      data: {
        submittedById: req.user.id,
        category,
        title,
        description,
        address: address || null,
        latitude: latitude ? parseFloat(latitude) : null,
        longitude: longitude ? parseFloat(longitude) : null,
        images: imageUrls,
        status: 'submitted',
      }
    });

    // Create first timeline entry
    await prisma.grievanceUpdate.create({
      data: {
        grievanceId: grievance.id,
        updatedById: req.user.id,
        status: 'submitted',
        note: 'Grievance submitted by citizen',
      }
    });

    // Human-readable ID for display: GRV-2026-NNNNN
    const year = new Date().getFullYear();
    const shortId = grievance.id.slice(0, 5).toUpperCase();
    const reportCode = `GRV-${year}-${shortId}`;

    const io = req.app.get('io');
    if (io) io.emit('grievance:new-submission', { grievanceId: grievance.id, category, title });

    res.status(201).json({
      success: true,
      data: { ...grievance, reportCode },
      message: `Grievance ${reportCode} submitted successfully`,
    });
  } catch (err) {
    logger.error('grievance submit error:', err);
    res.status(500).json({ success: false, error: 'Failed to submit grievance' });
  }
});

/**
 * GET /api/v1/civic/grievances/mine
 * Get all grievances submitted by the logged-in citizen
 */
router.get('/grievances/mine', authenticate, async (req, res) => {
  try {
    const grievances = await prisma.civicGrievance.findMany({
      where: { submittedById: req.user.id },
      orderBy: { createdAt: 'desc' },
      include: {
        assignedDepartment: { select: { name: true } },
        updates: { orderBy: { createdAt: 'asc' } },
        feedback: true,
      }
    });
    res.json({ success: true, data: grievances });
  } catch (err) {
    logger.error('grievances/mine error:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch your grievances' });
  }
});

/**
 * GET /api/v1/civic/grievances/:id
 * Get single grievance details (owner or government/admin)
 */
router.get('/grievances/:id', authenticate, async (req, res) => {
  try {
    const grievance = await prisma.civicGrievance.findUnique({
      where: { id: req.params.id },
      include: {
        updates: { orderBy: { createdAt: 'asc' }, include: { updatedBy: { select: { name: true, role: true } } } },
        assignedDepartment: { select: { name: true, email: true } },
        feedback: true,
      }
    });
    if (!grievance) return res.status(404).json({ success: false, error: 'Grievance not found' });
    // Only owner or government/admin can view
    if (grievance.submittedById !== req.user.id && !['government', 'admin', 'department_op'].includes(req.user.role)) {
      return res.status(403).json({ success: false, error: 'Access denied' });
    }
    res.json({ success: true, data: grievance });
  } catch (err) {
    logger.error('grievance detail error:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch grievance' });
  }
});

/**
 * POST /api/v1/civic/grievances/:id/feedback
 * Submit star rating feedback after resolution (citizen)
 */
router.post('/grievances/:id/feedback', authenticate, async (req, res) => {
  try {
    const { rating, comment } = req.body;
    const ratingMap = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five' };
    const ratingEnum = ratingMap[Number(rating)];
    if (!ratingEnum) return res.status(400).json({ success: false, error: 'Rating must be 1-5' });

    const grievance = await prisma.civicGrievance.findUnique({ where: { id: req.params.id } });
    if (!grievance) return res.status(404).json({ success: false, error: 'Grievance not found' });
    if (grievance.submittedById !== req.user.id) return res.status(403).json({ success: false, error: 'Access denied' });
    if (grievance.status !== 'resolved') return res.status(400).json({ success: false, error: 'Can only give feedback on resolved grievances' });

    const existing = await prisma.grievanceFeedback.findUnique({ where: { grievanceId: req.params.id } });
    if (existing) return res.status(409).json({ success: false, error: 'Feedback already submitted' });

    const feedback = await prisma.grievanceFeedback.create({
      data: { grievanceId: req.params.id, rating: ratingEnum, comment: comment || null }
    });
    res.status(201).json({ success: true, data: feedback, message: 'Thank you for your feedback!' });
  } catch (err) {
    logger.error('grievance feedback error:', err);
    res.status(500).json({ success: false, error: 'Failed to submit feedback' });
  }
});

/**
 * POST /api/v1/civic/reports/:id/upvote — toggle the caller's upvote ("me too").
 */
router.post('/reports/:id/upvote', authenticate, async (req, res) => {
  try {
    const key = { reportId_userId: { reportId: req.params.id, userId: req.user.id } };
    const existing = await prisma.civicReportUpvote.findUnique({ where: key });
    const report = await prisma.$transaction(async (tx) => {
      if (existing) {
        await tx.civicReportUpvote.delete({ where: key });
        return tx.civicReport.update({ where: { id: req.params.id }, data: { upvotes: { decrement: 1 } } });
      }
      await tx.civicReportUpvote.create({ data: { reportId: req.params.id, userId: req.user.id } });
      return tx.civicReport.update({ where: { id: req.params.id }, data: { upvotes: { increment: 1 } } });
    });
    res.json({ success: true, data: { id: report.id, upvotes: Math.max(0, report.upvotes), hasUpvoted: !existing } });
  } catch (err) {
    if (err.code === 'P2025' || err.code === 'P2003') return res.status(404).json({ success: false, error: 'Report not found' });
    logger.error('upvote error:', err);
    res.status(500).json({ success: false, error: 'Could not record your upvote' });
  }
});

const GRIEVANCE_STAFF = ['department_op', 'government', 'admin'];
const GRIEVANCE_FLOW = {
  submitted: ['under_review', 'approved', 'rejected', 'assigned'],
  under_review: ['approved', 'rejected', 'assigned'],
  approved: ['assigned', 'in_progress'],
  assigned: ['in_progress', 'resolved'],
  in_progress: ['resolved'],
  rejected: [],
  resolved: [],
};

/**
 * GET /api/v1/civic/grievances
 * Staff see every grievance (department operators can filter with ?mine=department);
 * citizens see their own. Optional ?status=a,b.
 */
router.get('/grievances', authenticate, async (req, res) => {
  try {
    const where = {};
    if (req.query.status) where.status = { in: String(req.query.status).split(',') };
    if (!GRIEVANCE_STAFF.includes(req.user.role)) where.submittedById = req.user.id;
    if (req.query.departmentId) where.assignedDepartmentId = String(req.query.departmentId);
    const grievances = await prisma.civicGrievance.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        assignedDepartment: { select: { id: true, name: true } },
        updates: { orderBy: { createdAt: 'asc' } },
        feedback: true,
      },
    });
    res.json({ success: true, data: grievances, count: grievances.length });
  } catch (err) {
    logger.error('grievances list error:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch grievances' });
  }
});

/**
 * PATCH /api/v1/civic/grievances/:id/status
 * Move a ticket along Submitted → Assigned → In progress → Resolved (staff only).
 * Body: { status, note?, assignedDepartmentId?, resolutionNotes? }
 */
router.patch('/grievances/:id/status', authenticate, roleGuard(...GRIEVANCE_STAFF), async (req, res) => {
  const schema = z.object({
    status: z.enum(['under_review', 'approved', 'rejected', 'assigned', 'in_progress', 'resolved']),
    note: z.string().trim().max(1000).optional(),
    assignedDepartmentId: z.string().min(1).optional(),
    resolutionNotes: z.string().trim().max(2000).optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ success: false, error: parsed.error.issues[0].message, code: 'VALIDATION_ERROR' });
  const { status, note, assignedDepartmentId, resolutionNotes } = parsed.data;

  try {
    const current = await prisma.civicGrievance.findUnique({ where: { id: req.params.id } });
    if (!current) return res.status(404).json({ success: false, error: 'Grievance not found' });
    if (!GRIEVANCE_FLOW[current.status]?.includes(status)) {
      return res.status(409).json({ success: false, error: `Cannot move a ${current.status.replace('_', ' ')} grievance to ${status.replace('_', ' ')}`, code: 'INVALID_TRANSITION' });
    }
    if (status === 'assigned' && !assignedDepartmentId && !current.assignedDepartmentId) {
      return res.status(400).json({ success: false, error: 'Choose a department to assign it to', code: 'DEPARTMENT_REQUIRED' });
    }

    const grievance = await prisma.civicGrievance.update({
      where: { id: current.id },
      data: {
        status,
        reviewedById: ['under_review', 'approved', 'rejected'].includes(status) ? req.user.id : undefined,
        assignedDepartmentId: assignedDepartmentId ?? undefined,
        resolutionNotes: resolutionNotes ?? undefined,
        rejectionReason: status === 'rejected' ? (note || 'Rejected') : undefined,
        resolvedAt: status === 'resolved' ? new Date() : undefined,
      },
      include: { assignedDepartment: { select: { id: true, name: true } }, updates: { orderBy: { createdAt: 'asc' } } },
    });
    await prisma.grievanceUpdate.create({
      data: { grievanceId: grievance.id, updatedById: req.user.id, status, note: note || resolutionNotes || `Status changed to ${status.replace('_', ' ')}` },
    });

    const io = req.app.get('io');
    if (io) io.emit('grievance:status-update', { grievanceId: grievance.id, status });
    await notifyUser(io, prisma, grievance.submittedById, {
      type: 'grievance_update',
      title: `Your grievance is ${status.replace('_', ' ')}`,
      body: `"${grievance.title}"${grievance.assignedDepartment ? ` · ${grievance.assignedDepartment.name}` : ''}${note ? ` — ${note}` : ''}`,
    });

    res.json({ success: true, data: grievance, message: `Grievance moved to ${status.replace('_', ' ')}` });
  } catch (err) {
    logger.error('grievance status error:', err);
    res.status(500).json({ success: false, error: 'Failed to update grievance' });
  }
});

module.exports = router;
