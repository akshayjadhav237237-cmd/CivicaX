import { useState, useEffect } from 'react';
import { 
  ClipboardList, Plus, CheckCircle2, Loader2, Star, ChevronDown, 
  ChevronRight, Building2, Clock, AlertCircle, Search, Filter, IndianRupee, ShieldCheck, MapPin
} from 'lucide-react';
import { GlassModal } from '../ui/GlassModal';
import { GlassButton } from '../ui/GlassButton';
import { GlassCard } from '../ui/GlassCard';
import { GlassBadge } from '../ui/GlassBadge';
import { GlassTimeline } from '../ui/GlassTimeline';
import api from '../../services/api';
import toast from 'react-hot-toast';
import { GrievanceImageGallery } from './GrievanceImageGallery';

const resolveImageUrl = (img) => {
  if (!img) return '';
  if (img.startsWith('http') || img.startsWith('blob:')) return img;
  const baseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001/api/v1';
  const origin = baseUrl.replace('/api/v1', '');
  return `${origin}${img}`;
};

const STATUS_COLOR = {
  submitted:   'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800/50',
  assigned:    'bg-yellow-100 text-yellow-800 dark:bg-yellow-950/60 dark:text-yellow-300 border-yellow-200 dark:border-yellow-800/50',
  in_progress: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300 border-orange-200 dark:border-orange-800/50',
  resolved:    'bg-green-100 text-green-800 dark:bg-green-950/60 dark:text-green-300 border-green-200 dark:border-green-800/50',
  rejected:    'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300 border-red-200 dark:border-red-800/50',
};

const CAT_ICONS = { 
  pothole: '🛣️', 
  broken_streetlight: '💡', 
  waste_management: '🗑️', 
  drainage: '🚰', 
  water_supply: '💧', 
  other: '📋' 
};

const errorText = (err, fallback) => err?.response?.data?.error || fallback;

/** SLA: 48 h for first review, then the department's estimate (default 7 days) to resolve. */
function slaText(g) {
  if (g.status === 'resolved') return `Resolved ${g.resolvedAt ? new Date(g.resolvedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''}`.trim();
  if (g.status === 'rejected') return 'Closed — not approved';
  const start = new Date(g.createdAt).getTime();
  const reviewed = !['submitted', 'under_review'].includes(g.status);
  const dueMs = reviewed ? start + (g.estimatedResolutionDays || 7) * 86400000 : start + 48 * 3600000;
  const left = dueMs - Date.now();
  const stage = reviewed ? 'resolution' : 'first review';
  if (left <= 0) return `SLA breached — ${stage} overdue by ${Math.ceil(-left / 3600000)}h`;
  return left > 48 * 3600000 ? `SLA: ${Math.ceil(left / 86400000)} days left for ${stage}` : `SLA: ${Math.ceil(left / 3600000)}h left for ${stage}`;
}

/** API grievance → the card's shape. */
const normalizeGrievance = (g) => ({
  ...g,
  trackingId: g.reportCode || `GRV-${new Date(g.createdAt).getFullYear()}-${String(g.id).slice(0, 5).toUpperCase()}`,
  slaStatus: slaText(g),
  budgetEstimate: g.approvedBudget != null ? `₹${Number(g.approvedBudget).toLocaleString('en-IN')} sanctioned` : 'Awaiting budget review',
  images: Array.isArray(g.images) ? g.images : [],
  updates: Array.isArray(g.updates) ? g.updates : [],
  feedback: g.feedback
    ? { ...g.feedback, rating: ({ one: 1, two: 2, three: 3, four: 4, five: 5 })[g.feedback.rating] ?? g.feedback.rating }
    : null,
});

function SubmitGrievanceModal({ isOpen, onClose, onSuccess }) {
  const [form, setForm] = useState({ 
    category: 'pothole', 
    title: '', 
    description: '', 
    address: '',
    budgetExpectation: 'standard'
  });
  const [images, setImages] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!form.title || form.description.trim().length < 20) {
      toast.error('Title required and description must be at least 20 characters.');
      return;
    }
    if (!form.address.trim()) {
      toast.error('Please enter a location or ward address.');
      return;
    }
    setIsSubmitting(true);

    try {
      const fd = new FormData();
      fd.append('category', form.category);
      fd.append('title', form.title.trim());
      fd.append('description', form.description.trim());
      fd.append('address', form.address.trim());
      images.forEach((img) => fd.append('images', img));
      const res = await api.post('/civic/grievances', fd);
      const g = res.data.data;
      onSuccess(normalizeGrievance({ ...g, updates: [{ id: `u-${g.id}`, status: 'submitted', note: 'Grievance submitted by citizen', createdAt: g.createdAt }] }));
      toast.success(res.data.message || 'Grievance submitted');
      onClose();
      setForm({ category: 'pothole', title: '', description: '', address: '', budgetExpectation: 'standard' });
      setImages([]);
    } catch (err) {
      toast.error(errorText(err, 'Could not submit your grievance. Please try again.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <GlassModal isOpen={isOpen} onClose={onClose} title="📋 Submit Formal Civic Grievance" size="lg">
      <div className="space-y-4">
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Formal grievances are routed for government departmental budget sanction and monitored with strict SLA tracking.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 block mb-1.5">
              Category
            </label>
            <select 
              className="glass-input w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700" 
              value={form.category} 
              onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
            >
              <option value="pothole">🛣️ Road Resurfacing & Potholes</option>
              <option value="broken_streetlight">💡 Streetlighting & Grid Electrification</option>
              <option value="waste_management">🗑️ Waste Management & Sanitation</option>
              <option value="drainage">🚰 Stormwater Drainage & Culverts</option>
              <option value="water_supply">💧 Potable Water Pipeline & Pressure</option>
              <option value="other">📋 Public Works & Infrastructure</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 block mb-1.5">
              Grievance Title
            </label>
            <input 
              className="glass-input w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700" 
              placeholder="e.g. Sanctioning of Culvert Replacement" 
              value={form.title} 
              onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 block mb-1.5">
            Detailed Petition Description (min 20 characters)
          </label>
          <textarea 
            rows={4} 
            className="glass-input w-full text-sm p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 resize-none" 
            placeholder="Explain background, historical flooding / hazard issues, resident signatures, and expected municipal action..." 
            value={form.description} 
            onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
          />
          <div className="flex justify-between items-center mt-1">
            <p className={`text-xs ${form.description.length < 20 ? 'text-red-500 font-medium' : 'text-green-600 font-bold'}`}>
              {form.description.length}/20 min chars
            </p>
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 block mb-1.5">
            Location Address / Ward
          </label>
          <input 
            className="glass-input w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700" 
            placeholder="e.g. Sector 7 Junction, MG Road, Ward 12" 
            value={form.address} 
            onChange={e => setForm(f => ({ ...f, address: e.target.value }))}
          />
        </div>

        <div>
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 block mb-1.5">
            Photo Attachments (Optional, max 3)
          </label>
          <input 
            type="file" 
            accept="image/*" 
            multiple 
            onChange={e => setImages(Array.from(e.target.files).slice(0,3))}
            className="w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 dark:file:bg-blue-950/50 dark:file:text-blue-300 cursor-pointer"
          />
          {images.length > 0 && (
            <div className="flex gap-2 mt-2">
              {images.map((file, i) => (
                <div key={i} className="relative w-14 h-14 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                  <img src={URL.createObjectURL(file)} alt="Preview" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setImages(prev => prev.filter((_, idx) => idx !== i))}
                    className="absolute top-0.5 right-0.5 bg-red-600 text-white rounded-full w-4 h-4 flex items-center justify-center text-[9px] hover:bg-red-700 font-bold"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <GlassButton variant="ghost" onClick={onClose} className="flex-1">Cancel</GlassButton>
          <GlassButton variant="primary" onClick={handleSubmit} disabled={isSubmitting} className="flex-1 flex items-center justify-center gap-2">
            {isSubmitting ? <><Loader2 size={14} className="animate-spin"/> Submitting Grievance...</> : <><Plus size={14}/> Submit Grievance</>}
          </GlassButton>
        </div>
      </div>
    </GlassModal>
  );
}

function GrievanceCard({ grievance, onFeedbackSubmit }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');

  const handleFeedback = async () => {
    try {
      await api.post(`/civic/grievances/${grievance.id}/feedback`, { rating, comment: feedbackComment });
      onFeedbackSubmit(grievance.id, { rating, comment: feedbackComment });
      toast.success('Thank you for rating this resolution!');
      setIsFeedbackOpen(false);
    } catch (err) {
      toast.error(errorText(err, 'Could not save your rating'));
    }
  };

  return (
    <GlassCard padding="p-5" className="border border-slate-200 dark:border-slate-800 hover:shadow-md transition-shadow">
      <div className="flex items-start gap-4">
        <span className="text-2xl p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 flex-shrink-0">
          {CAT_ICONS[grievance.category] || '📋'}
        </span>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1.5">
            <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
              {grievance.trackingId}
            </span>
            <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider ${STATUS_COLOR[grievance.status] || STATUS_COLOR.submitted}`}>
              {(grievance?.status || 'submitted').replace(/_/g, ' ')}
            </span>
            {grievance.slaStatus && (
              <span className="text-xs px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 font-semibold border border-blue-200 dark:border-blue-800/40">
                ⏱️ {grievance.slaStatus}
              </span>
            )}
          </div>

          <h4 className="font-bold text-slate-900 dark:text-slate-100 text-base leading-snug mb-1" style={{ fontFamily: 'var(--font-heading)' }}>
            {grievance.title}
          </h4>

          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed mb-2">
            {grievance.description}
          </p>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            {grievance.assignedDepartment && (
              <span className="flex items-center gap-1 font-medium">
                <Building2 size={13} className="text-blue-500" />
                <span>{grievance.assignedDepartment.name}</span>
              </span>
            )}
            {grievance.budgetEstimate && (
              <span className="flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                <IndianRupee size={12} />
                <span>{grievance.budgetEstimate}</span>
              </span>
            )}
            <span className="flex items-center gap-1">
              <MapPin size={13} className="text-red-500" />
              <span>{grievance.address}</span>
            </span>
            <span>
              {new Date(grievance.createdAt).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })}
            </span>
          </div>
        </div>

        <button 
          onClick={() => setIsOpen(o => !o)} 
          className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
          title={isOpen ? 'Collapse details' : 'Expand details'}
        >
          {isOpen ? <ChevronDown size={18}/> : <ChevronRight size={18}/>}
        </button>
      </div>

      {isOpen && (
        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4 animate-fadeIn">
          {grievance.images && grievance.images.length > 0 && (
            <div>
              <p className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-2">
                Attached Field Photos
              </p>
              <GrievanceImageGallery images={grievance.images.map(resolveImageUrl)} />
            </div>
          )}

          <div>
            <p className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-2">
              Resolution Audit Trail
            </p>
            <div className="bg-slate-50 dark:bg-slate-900/60 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800">
              {grievance.updates?.length > 0 ? (
                <GlassTimeline events={grievance.updates.map(u => ({
                  id: u.id,
                  status: u.status,
                  label: `Status: ${(u?.status || 'submitted').replace(/_/g,' ').toUpperCase()}`,
                  description: u.note,
                  timestamp: u.createdAt
                }))} />
              ) : (
                <p className="text-xs text-slate-400 py-2 text-center">No updates recorded yet.</p>
              )}
            </div>
          </div>

          {/* Feedback option for resolved grievances */}
          {grievance.status === 'resolved' && !grievance.feedback && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-amber-900 dark:text-amber-200">Grievance Resolved</p>
                <p className="text-[11px] text-amber-700 dark:text-amber-400">Please provide feedback to help rate department performance.</p>
              </div>
              <GlassButton size="sm" onClick={() => setIsFeedbackOpen(true)} className="text-xs gap-1">
                <Star size={12}/> Rate Resolution
              </GlassButton>
            </div>
          )}

          {grievance.feedback && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 size={16} className="text-emerald-500 flex-shrink-0" />
              <span>Feedback Registered: <strong>{grievance.feedback.rating} / 5 Stars</strong> — "{grievance.feedback.comment}"</span>
            </div>
          )}
        </div>
      )}

      {/* Feedback Modal */}
      <GlassModal isOpen={isFeedbackOpen} onClose={() => setIsFeedbackOpen(false)} title="⭐ Rate Resolution Quality">
        <div className="space-y-4">
          <p className="text-sm text-slate-700 dark:text-slate-300">
            How satisfied are you with the municipal resolution of: <br/><strong>{grievance.title}</strong>?
          </p>
          <div className="flex gap-3 justify-center py-2">
            {[1,2,3,4,5].map(s => (
              <button 
                key={s} 
                onClick={() => setRating(s)}
                className="p-1 hover:scale-125 transition-transform cursor-pointer"
              >
                <Star size={32} className={s <= rating ? 'text-yellow-400 fill-yellow-400' : 'text-slate-300 dark:text-slate-600'}/>
              </button>
            ))}
          </div>
          <textarea 
            rows={3} 
            className="glass-input w-full text-sm p-3 rounded-xl border border-slate-200 dark:border-slate-700 resize-none" 
            placeholder="Tell us about work quality, contractor behavior, or timeliness..." 
            value={feedbackComment} 
            onChange={e => setFeedbackComment(e.target.value)}
          />
          <div className="flex gap-3 pt-2">
            <GlassButton variant="ghost" onClick={() => setIsFeedbackOpen(false)} className="flex-1">Cancel</GlassButton>
            <GlassButton variant="primary" onClick={handleFeedback} className="flex-1">Submit Rating</GlassButton>
          </div>
        </div>
      </GlassModal>
    </GlassCard>
  );
}

export function CivicGrievancePanel() {
  const [grievances, setGrievances] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitOpen, setIsSubmitOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const fetchGrievances = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/civic/grievances/mine');
      setGrievances((Array.isArray(res.data?.data) ? res.data.data : []).map(normalizeGrievance));
    } catch (err) {
      toast.error(errorText(err, 'Could not load your grievances'));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { 
    fetchGrievances(); 
  }, []);

  const handleNewGrievance = (item) => {
    setGrievances(prev => [item, ...prev]);
  };

  const handleFeedbackSubmit = (id, feedback) => {
    setGrievances(prev => prev.map(g => g.id === id ? { ...g, feedback } : g));
  };

  const filteredGrievances = grievances.filter(g => {
    const q = searchQuery.toLowerCase();
    const matchSearch = 
      (g.trackingId || '').toLowerCase().includes(q) ||
      (g.title || '').toLowerCase().includes(q) ||
      (g.description || '').toLowerCase().includes(q) ||
      (g.address || '').toLowerCase().includes(q) ||
      (g.assignedDepartment?.name || '').toLowerCase().includes(q);

    const matchStatus = statusFilter === 'all' || g.status === statusFilter;
    return matchSearch && matchStatus;
  });

  return (
    <div className="space-y-6">
      {/* Header & New Grievance CTA */}
      <GlassCard padding="p-5" className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-orange-100 dark:bg-orange-950/50 text-orange-600 dark:text-orange-400">
              <ClipboardList size={22}/>
            </span>
            <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100" style={{ fontFamily: 'var(--font-heading)' }}>
              Citizen Grievances & SLA Portal
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Submit formal municipal grievances requiring departmental budget allocation, engineering approval, and SLA enforcement.
          </p>
        </div>

        <GlassButton variant="primary" onClick={() => setIsSubmitOpen(true)} className="gap-1.5 shadow-md flex-shrink-0">
          <Plus size={16}/> New Grievance
        </GlassButton>
      </GlassCard>

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex-1 relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
          <input 
            type="text" 
            placeholder="Search tracking ID (GRV-2026-101), title, department..." 
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:border-blue-500 shadow-sm"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {[
            { id: 'all', label: 'All' },
            { id: 'submitted', label: 'Submitted' },
            { id: 'assigned', label: 'Assigned' },
            { id: 'in_progress', label: 'In Progress' },
            { id: 'resolved', label: 'Resolved' },
          ].map(pill => (
            <button
              key={pill.id}
              onClick={() => setStatusFilter(pill.id)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                statusFilter === pill.id
                  ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm font-bold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      {isLoading && grievances.length === 0 ? (
        <GlassCard padding="p-10" className="text-center"><p className="text-sm text-slate-500">Loading your grievances…</p></GlassCard>
      ) : filteredGrievances.length === 0 ? (
        <GlassCard padding="p-10" className="text-center">
          <ClipboardList size={40} className="mx-auto text-slate-300 dark:text-slate-600 mb-3"/>
          <p className="text-slate-800 dark:text-slate-200 font-bold text-sm">No grievances match this query</p>
          <p className="text-slate-500 dark:text-slate-400 text-xs mt-1">
            Grievances go through departmental review for budget sanctioning.
          </p>
          <GlassButton size="sm" variant="primary" onClick={() => setIsSubmitOpen(true)} className="mt-4 mx-auto gap-1">
            <Plus size={14}/> Submit Your First Grievance
          </GlassButton>
        </GlassCard>
      ) : (
        <div className="space-y-4">
          {filteredGrievances.map(g => (
            <GrievanceCard key={g.id} grievance={g} onFeedbackSubmit={handleFeedbackSubmit} />
          ))}
        </div>
      )}

      <SubmitGrievanceModal
        isOpen={isSubmitOpen}
        onClose={() => setIsSubmitOpen(false)}
        onSuccess={handleNewGrievance}
      />
    </div>
  );
}
