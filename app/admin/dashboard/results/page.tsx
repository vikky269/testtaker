'use client';

// app/admin/dashboard/results/page.tsx

import { useEffect, useState, useMemo } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { getLearningCategory, LEARNING_CATEGORIES, type LearningCategory } from '@/app/utils/reviewUtils';
import { PACKAGES, CUSTOM_PACKAGE_SUBJECTS, ADDITIONAL_PROGRAMS, getSuggestedPackage, generateRecommendationPDF, type PackageOption, type CustomPackageSubject } from '@/app/utils/generateRecommendation';
import { getPricingTable, computePrice, type ComputedPrice, type GradePricing } from '@/app/utils/pricingData';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'react-hot-toast';
import { PageHeader, cardClass, cardHoverClass } from '../ui';

const COMMENT_MAX = 750; // max characters for evaluator's comment (renders well on PDF)

const CAT_ACCENT: Record<LearningCategory['name'], string> = {
  WHIZZES: '#16a34a',
  ACES: '#15803d',
  EXPLORERS: '#2563eb',
  RISERS: '#d97706',
  ADAPTERS: '#7c3aed',
};


// ── Time helpers — used by the modal AND when saving the recommendation ──────
const fmtTime = (s?: number | null) =>
  s ? `${Math.floor(s / 60)}m ${Math.round(s % 60)}s` : '—';

const getTimes = (s: StudentResult, saved?: any | null) =>
  saved ?? {
    total:   fmtTime(s.total_time),
    math:    fmtTime(s.math_duration),
    ela:     fmtTime(s.ela_duration),
    science: fmtTime(s.science_duration),
  };

interface StudentResult {
  id?: string;
  full_name: string;
  email: string;
  grade: string;
  gender?: string;
  math_score: number;
  ela_score: number | null;
  science_score: number | null;
  overall_score: number;
  total_time: number;
  test_type?: string;
  created_at?: string;
  math_duration?:    number | null;
  ela_duration?:     number | null;
  science_duration?: number | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
const ScorePill = ({ value }: { value: number | null }) => {
  if (value == null) return <span className="text-gray-300 text-xs">—</span>;
  const cls = value >= 80 ? 'bg-green-100 text-green-800'
    : value >= 61 ? 'bg-blue-100 text-blue-800'
    : value >= 31 ? 'bg-yellow-100 text-yellow-800'
    : 'bg-purple-100 text-purple-800';
  return <span className={`text-xs font-semibold px-2 py-0.5 rounded-md ${cls}`}>{Math.round(value)}%</span>;
};

const CategoryBadge = ({ cat }: { cat: LearningCategory }) => (
  <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${cat.bgColor} ${cat.color}`}>{cat.name}</span>
);

// ── Price computation ─────────────────────────────────────────────────────────
// Normal mode:  SM rate = standard rate − adjuster; SM fee = SM rate × SM sessions.
// Budget mode:  parentBudget > 0 → SM fee = budget; SM rate = budget ÷ SM sessions.
//               The hourly-rate adjuster is then DERIVED (standard − SM rate).
function computePriceWithAdjuster(
  standardHourlyRate: number,
  monthlyHours: number,      // package default — used for standard column (never changes)
  adjuster: number,
  smSessions?: number,       // actual SM session count (default + delta)
  parentBudget?: number,     // parent's target monthly amount (0/undefined = off)
): ComputedPrice {
  const sessions = smSessions ?? monthlyHours;

  // Standard rate always uses the original package monthlyHours
  const standardMonthlyFee = Math.round(standardHourlyRate * monthlyHours);

  let smHourlyRate: number;
  let smMonthlyFee: number;

  if (parentBudget && parentBudget > 0 && sessions > 0) {
    // Budget mode — the parent's amount drives everything
    smMonthlyFee = Math.round(parentBudget);
    smHourlyRate = parentBudget / sessions;
  } else {
    // Normal mode — signed adjuster (+ raises SM rate, − discounts it)
    smHourlyRate = standardHourlyRate + adjuster;
    smMonthlyFee = Math.round(smHourlyRate * sessions);
  }

  const smBiweekly = smMonthlyFee / 2;

  const savingsPercent = standardMonthlyFee > 0
    ? Math.round(((standardMonthlyFee - smMonthlyFee) / standardMonthlyFee) * 100)
    : 0;
  const smInvestment = standardMonthlyFee - smMonthlyFee;

  return {
    sessions,
    standardHourlyRate,
    standardMonthlyFee,
    smHourlyRate,
    smMonthlyFee,
    smBiweekly,
    savingsPercent,
    smInvestment,
  };
}

// ── Stepper control ───────────────────────────────────────────────────────────
const Stepper = ({
  value, onChange, min, max, prefix = '', suffix = '',
  colorClass = 'text-gray-700', showSign = false,
}: {
  value: number; onChange: (v: number) => void;
  min: number; max: number;
  prefix?: string; suffix?: string; colorClass?: string;
  showSign?: boolean; // display "+2" for positive deltas
}) => (
  <div className="flex items-center justify-center gap-1">
    <button
      onClick={() => onChange(Math.max(min, value - 1))}
      className="w-6 h-6 rounded-md bg-gray-100 hover:bg-red-100 text-gray-600 hover:text-red-600 text-sm font-bold cursor-pointer transition-colors flex items-center justify-center">
      −
    </button>
    {/* <span className={`text-xs font-bold min-w-[42px] text-center ${colorClass}`}>
      {prefix}{showSign && value > 0 ? '+' : ''}{value}{suffix}
    </span> */}
    <span className={`text-xs font-bold min-w-[42px] text-center ${colorClass}`}>
      {value < 0 ? '−' : showSign && value > 0 ? '+' : ''}{prefix}{Math.abs(value)}{suffix}
    </span>
    <button
      onClick={() => onChange(Math.min(max, value + 1))}
      className="w-6 h-6 rounded-md bg-gray-100 hover:bg-green-100 text-gray-600 hover:text-green-600 text-sm font-bold cursor-pointer transition-colors flex items-center justify-center">
      +
    </button>
  </div>
);

// ── PriceCard — pricing table with session delta, rate adjuster + budget ─────
function PriceCard({
  price, packageLabel, adjuster, onAdjusterChange,
  sessionDelta, onSessionDeltaChange, defaultSessions,
  parentBudget, packageSubtitle, onParentBudgetChange,
}: {
  price: ComputedPrice;
  packageLabel: string;
  packageSubtitle: string;
  adjuster: number;
  onAdjusterChange: (val: number) => void;
  sessionDelta: number;                       // 0 = no adjustment
  onSessionDeltaChange: (val: number) => void;
  defaultSessions: number;
  parentBudget: number;
  onParentBudgetChange: (val: number) => void;
}) {
  const budgetActive = parentBudget > 0;
  // In budget mode the hourly-rate adjuster is derived automatically (signed)
  const derivedAdjuster = price.smHourlyRate - price.standardHourlyRate;

  return (
    <div className="rounded-2xl border border-gray-100 overflow-hidden">
      {/* Header */}
      <div className="bg-[#1a2e05] text-white px-4 py-3 text-center">
        <p className="text-xs font-bold uppercase tracking-widest opacity-70 mb-0.5">{packageLabel}</p>
        {/* <p className="text-xs opacity-60">Math Tutoring + Programme</p> */}
        <p className="text-xs opacity-60">{packageSubtitle}</p>
      </div>

      {/* Table */}
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="bg-gray-50">
            <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 w-2/5"> </th>
            <th className="px-3 py-2 text-center text-xs font-medium text-gray-500">Standard Rate</th>
            <th className="px-3 py-2 text-center text-xs font-bold text-green-700 bg-green-50">SmartMathz Offer</th>
            <th className="px-3 py-2 text-center text-xs font-medium text-gray-400 w-32">Adjust</th>
          </tr>
        </thead>
        <tbody>
          {/* Sessions / Month — delta adjuster, starts at 0 */}
          <tr className="border-t border-gray-100">
            <td className="px-3 py-2 text-xs text-gray-500">Sessions / Month</td>
            <td className="px-3 py-2 text-center text-sm font-semibold text-gray-700">{defaultSessions}</td>
            <td className="px-3 py-2 text-center text-sm font-bold text-yellow-600 bg-yellow-50">{price.sessions}</td>
            <td className="px-3 py-2">
              <Stepper
                value={sessionDelta}
                onChange={onSessionDeltaChange}
                min={1 - defaultSessions}
                max={100 - defaultSessions}
                suffix=" sess"
                showSign
                colorClass="text-yellow-600"
              />
            </td>
          </tr>

          {/* Hourly Rate — manual adjuster, or auto-derived in budget mode */}
          <tr className="border-t border-gray-100">
            <td className="px-3 py-2 text-xs text-gray-500">
              Hourly Rate
              {budgetActive && (
                <span className="block text-[10px] text-blue-500 font-semibold">auto · budget ÷ sessions</span>
              )}
            </td>
            <td className="px-3 py-2 text-center text-sm font-semibold text-gray-700">${price.standardHourlyRate.toFixed(2)}</td>
            <td className="px-3 py-2 text-center text-sm font-bold text-yellow-600 bg-yellow-50">${price.smHourlyRate.toFixed(2)}</td>
            <td className="px-3 py-2">
              {budgetActive ? (
                <p className={`text-center text-[11px] font-bold ${derivedAdjuster < 0 ? 'text-red-500' : 'text-green-600'}`}>
                  {derivedAdjuster < 0 ? '−' : '+'}${Math.abs(derivedAdjuster).toFixed(2)}
                  <span className="block text-[10px] font-normal text-gray-400 italic">auto</span>
                </p>
              ) : (
                <Stepper
                  value={adjuster}
                  onChange={onAdjusterChange}
                  min={-50} max={50}
                  prefix="$"
                  colorClass={adjuster < 0 ? 'text-red-500' : 'text-green-600'}
                />
              )}
            </td>
          </tr>

          {/* Parent Budget */}
          <tr className={`border-t border-gray-100 ${budgetActive ? 'bg-blue-50/50' : ''}`}>
            <td className="px-3 py-2 text-xs text-gray-500">
              Final Adjuster
              {/* <span className="block text-[10px] text-gray-400">amount the parent wants to pay</span> */}
            </td>
            <td className="px-3 py-2 text-center text-xs text-gray-300">—</td>
            <td className="px-3 py-2 text-center text-sm font-bold text-blue-600">
              {budgetActive ? `$${Math.round(parentBudget)}` : '—'}
            </td>
            <td className="px-3 py-2">
              <div className="flex items-center justify-center gap-1">
                <span className="text-xs text-gray-400">$</span>
                <input
                  type="number" min={0} step={10}
                  value={parentBudget || ''}
                  placeholder="0"
                  onChange={e => onParentBudgetChange(Math.max(0, parseFloat(e.target.value) || 0))}
                  className="w-20 px-2 py-1 text-xs font-bold text-blue-600 border border-gray-200 rounded-lg text-center focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white"
                />
                {budgetActive && (
                  <button
                    onClick={() => onParentBudgetChange(0)}
                    title="Clear budget"
                    className="w-5 h-5 rounded-md bg-gray-100 hover:bg-red-100 text-gray-400 hover:text-red-500 text-[10px] font-bold cursor-pointer flex items-center justify-center">
                    ✕
                  </button>
                )}
              </div>
            </td>
          </tr>

          {/* Monthly Fee */}
          <tr className="border-t border-gray-100">
            <td className="px-3 py-2 text-xs text-gray-500">Monthly Fee</td>
            <td className="px-3 py-2 text-center text-sm font-semibold text-gray-700">${price.standardMonthlyFee}</td>
            <td className="px-3 py-2 text-center text-sm font-bold text-green-700 bg-green-50">${price.smMonthlyFee}</td>
            <td className="px-3 py-2"></td>
          </tr>

          {/* Bi-Weekly */}
          <tr className="border-t border-gray-100">
            <td className="px-3 py-2 text-xs text-gray-500">Bi-Weekly</td>
            <td className="px-3 py-2 text-center text-sm font-semibold text-gray-700">${(price.standardMonthlyFee / 2).toFixed(0)}</td>
            <td className="px-3 py-2 text-center text-sm font-bold text-green-700 bg-green-50">${price.smBiweekly.toFixed(1)}</td>
            <td className="px-3 py-2"></td>
          </tr>
        </tbody>
      </table>

      {/* Savings strip */}
      <div className="bg-green-50 border-t border-green-100 px-4 py-3 flex items-center justify-between">
        <div>
          <p className="text-xs text-green-700 font-semibold">% Savings</p>
          <p className="text-sm font-bold text-green-800">
            {price.savingsPercent}% <span className="text-xs font-normal text-green-600">Per Month</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-green-700 font-semibold">SmartMathz Investment</p>
          <p className="text-sm font-bold text-green-800">
            ${price.smInvestment} <span className="text-xs font-normal text-green-600">Per Month</span>
          </p>
        </div>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function ResultsPage() {
  const [results, setResults]   = useState<StudentResult[]>([]);
  const [filtered, setFiltered] = useState<StudentResult[]>([]);
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState('');
  const [gradeFilter, setGradeFilter] = useState('All Grades');
  const [catFilter, setCatFilter]     = useState('All Categories');

  // Modal state
  const [selectedStudent, setSelectedStudent] = useState<StudentResult | null>(null);
  const [selectedPackage, setSelectedPackage] = useState<PackageOption>(PACKAGES[0]);
  const [customSubjects, setCustomSubjects]   = useState<CustomPackageSubject[]>([]);
  const [instructorName, setInstructorName]   = useState('');
  const [newSubjectName, setNewSubjectName]   = useState(CUSTOM_PACKAGE_SUBJECTS[0].name);
  const [newSubjectHours, setNewSubjectHours] = useState(1);
  const [instructorComment, setInstructorComment] = useState('');
  const [additionalPrograms, setAdditionalPrograms] = useState<string[]>([]);
  const [newProgram, setNewProgram]     = useState('');
  const [customProgramText, setCustomProgramText] = useState('');

  //new modal states
  const router       = useRouter();
  const searchParams = useSearchParams();
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [editingRecId, setEditingRecId] = useState<string | null>(null);
  const [editingTimes, setEditingTimes] = useState<any | null>(null);
  const [saving, setSaving]             = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StudentResult | null>(null);
  const [actionsTarget, setActionsTarget] = useState<StudentResult | null>(null);
  const [deleting, setDeleting]         = useState(false);

  // Pricing adjusters — ALL start at zero
  const [adjuster, setAdjuster]         = useState<number>(0); // $ off per hour
  const [sessionDelta, setSessionDelta] = useState<number>(0); // ± sessions vs package default
  const [parentBudget, setParentBudget] = useState<number>(0); // parent's target $/month (0 = off)

  // Custom package rate
  const [customStdRate, setCustomStdRate] = useState<number>(50);

  // ── Load data ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      const [{ data, error }, gedSubs] = await Promise.all([
        supabase.from('leaderboard').select('*').order('overall_score', { ascending: false }),
        supabase
          .from('test_submissions')
          .select('email, created_at, durations')
          .eq('test_type', 'ged'),
      ]);

      // Practice/mock must not sit in Pending — hide any GED leaderboard rows that
      // match a practice/mock submission (covers rows created before routing fix).
      const skipKeys = new Set<string>();
      for (const sub of gedSubs.data ?? []) {
        const mode = sub.durations?.assessment_mode || sub.durations?.mode;
        if (mode !== 'practice' && mode !== 'mock') continue;
        const email = (sub.email || '').toLowerCase();
        if (!email || !sub.created_at) continue;
        const day = String(sub.created_at).slice(0, 10);
        skipKeys.add(`${email}|${day}`);
      }

      // Dedicated bank exams have their own admin routes — keep them out of Pending.
      const DEDICATED_BANK_TYPES = new Set(['ssat', 'psat', 'sat', 'shsat']);
      const DEDICATED_BANK_GRADES = new Set(['ssat', 'psat', 'sat', 'shsat']);

      const rows = (data ?? []).filter((r) => {
        const type = String(r.test_type || '').toLowerCase();
        const grade = String(r.grade || '').toLowerCase();
        if (DEDICATED_BANK_TYPES.has(type) || DEDICATED_BANK_GRADES.has(grade)) {
          return false;
        }
        if (r.test_type !== 'ged') return true;
        const email = (r.email || '').toLowerCase();
        const day = r.created_at ? String(r.created_at).slice(0, 10) : '';
        if (email && day && skipKeys.has(`${email}|${day}`)) return false;
        return true;
      });

      if (!error) { setResults(rows); setFiltered(rows); }
      setLoading(false);
    };
    load();
  }, []);

// Load which students already have a saved recommendation — new useEffect:
  useEffect(() => {
    const loadCompleted = async () => {
      const { data } = await supabase
        .from('completed_recommendations').select('leaderboard_id');
      if (data) setCompletedIds(new Set(data.map(r => r.leaderboard_id).filter(Boolean) as string[]));
    };
    loadCompleted();
  }, []);

  useEffect(() => {
    let out = [...results];
    // Hide students whose recommendation has been saved
    out = out.filter(r => !(r.id && completedIds.has(String(r.id))));
    if (gradeFilter !== 'All Grades')   out = out.filter(r => r.grade === gradeFilter);
    if (catFilter !== 'All Categories') out = out.filter(r => getLearningCategory(r.overall_score).name === catFilter);
    if (search) out = out.filter(r =>
      r.full_name.toLowerCase().includes(search.toLowerCase()) ||
      r.email.toLowerCase().includes(search.toLowerCase())
    );
    setFiltered(out);
  }, [results, search, gradeFilter, catFilter, completedIds]);


// Edit deep-link — pre-populates the modal when arriving from the completed page:

  useEffect(() => {
    const editId = searchParams.get('edit');
    if (!editId || loading) return;
    const loadRec = async () => {
      const { data: rec } = await supabase
        .from('completed_recommendations').select('*').eq('id', editId).single();
      if (!rec) { toast.error('Recommendation not found.'); return; }
      setEditingRecId(rec.id);
      setEditingTimes(rec.times);
      setSelectedStudent({
        id:            rec.leaderboard_id ?? undefined,
        full_name:     rec.student_name,
        email:         rec.student_email ?? '',
        grade:         rec.grade,
        gender:        rec.gender ?? undefined,
        math_score:    rec.math_score,
        ela_score:     rec.ela_score,
        science_score: rec.science_score,
        overall_score: rec.overall_score,
        total_time:    0,
      });
      setSelectedPackage(PACKAGES.find(p => p.id === rec.package_id) ?? PACKAGES[0]);
      setCustomSubjects(rec.custom_subjects ?? []);
      setAdditionalPrograms(rec.additional_programs ?? []);
      setAdjuster(rec.adjuster ?? 0);
      setSessionDelta((rec.sessions ?? 0) - (rec.default_sessions ?? 0));
      setParentBudget(rec.parent_budget ?? 0);
      setCustomStdRate(rec.custom_std_rate ?? 50);
      setInstructorName(rec.instructor_name ?? '');
      setInstructorComment(rec.instructor_comment ?? '');
    };
    loadRec();
  }, [searchParams, loading]);

  const allGrades = ['All Grades', ...Array.from(new Set(results.map(r => r.grade))).sort()];
  const categoryCounts = LEARNING_CATEGORIES.map(c => ({
    ...c,
    count: results.filter(r => getLearningCategory(r.overall_score).name === c.name).length,
  }));

  // Custom package hours
  const customWeeklyHours  = customSubjects.reduce((s, c) => s + c.hours, 0);
  const customMonthlyHours = customWeeklyHours * 4;

  // ── Pricing ────────────────────────────────────────────────────────────────
  const pricingTable: GradePricing | null = useMemo(() => {
    if (!selectedStudent) return null;
    const cat = getLearningCategory(selectedStudent.overall_score);
    return getPricingTable(cat.name, selectedStudent.grade);
  }, [selectedStudent]);

  // Default sessions from the selected package
  const defaultSessions = useMemo(() => {
    if (selectedPackage.id === 'custom') return customMonthlyHours;
    if (!pricingTable) return 8;
    return selectedPackage.id === 'I'  ? pricingTable.packageI.monthlyHours
         : selectedPackage.id === 'II' ? pricingTable.packageII.monthlyHours
         : pricingTable.packageIII.monthlyHours;
  }, [selectedPackage, pricingTable, customMonthlyHours]);

  // Actual SM session count = package default + zero-based delta (never below 1)
  const smSessions = useMemo(
    () => Math.max(1, defaultSessions + sessionDelta),
    [defaultSessions, sessionDelta]
  );

  const computedPrice: ComputedPrice | null = useMemo(() => {
    if (selectedPackage.id === 'custom') {
      if (customMonthlyHours === 0) return null;
      return computePriceWithAdjuster(customStdRate, customMonthlyHours, adjuster, smSessions, parentBudget);
    }
    if (!pricingTable) return null;
    const pp = selectedPackage.id === 'I'  ? pricingTable.packageI
             : selectedPackage.id === 'II' ? pricingTable.packageII
             : pricingTable.packageIII;
    return computePriceWithAdjuster(pp.standardHourlyRate, pp.monthlyHours, adjuster, smSessions, parentBudget);
  }, [selectedPackage, pricingTable, customStdRate, customMonthlyHours, adjuster, smSessions, parentBudget]);

  // ── Open modal — all adjusters reset to zero ───────────────────────────────
  const openModal = (s: StudentResult) => {
    setSelectedStudent(s);
    const suggested = getSuggestedPackage({ math: s.math_score, ela: s.ela_score, science: s.science_score });
    setSelectedPackage(suggested);
    setCustomSubjects([]);
    setInstructorName('');
    setCustomStdRate(50);
    setAdjuster(0);
    setSessionDelta(0);
    setParentBudget(0);
    setInstructorComment('');
    setNewProgram('');
    setCustomProgramText('');
  };

  // When package changes, reset adjusters. Custom defaults from Package III.
  const handlePackageChange = (pkg: PackageOption) => {
    setSelectedPackage(pkg);
    setAdjuster(0);
    setSessionDelta(0);
    setParentBudget(0);
    setNewProgram('');
    setCustomProgramText('');

    if (pkg.id === 'custom') {
      const pkgIII = PACKAGES.find((p) => p.id === 'III')!;
      const weeklyHours = pkgIII.hoursPerWeek ?? 5; // Package III = 5hrs/wk · 20hrs/mo
      const stdRate = pricingTable?.packageIII.standardHourlyRate ?? 41;
      setCustomStdRate(stdRate);

      // Seed subjects like Package III: Math + up to 2 additional programs
      const extras = [...additionalPrograms].slice(0, 2);
      const fallbacks = ['English Language Arts', 'Science', 'Coding'];
      for (const name of fallbacks) {
        if (extras.length >= 2) break;
        if (!extras.includes(name)) extras.push(name);
      }
      const extraHoursEach = 1;
      const mathHours = Math.max(1, weeklyHours - extras.length * extraHoursEach);
      setCustomSubjects([
        { name: 'Mathematics', hours: mathHours },
        ...extras.map((name) => ({ name, hours: extraHoursEach })),
      ]);
    } else {
      setCustomSubjects([]);
    }
  };

// handle delete function to delete entries by admin
  const handleDelete = async () => {
    if (!deleteTarget) return;
    if (!deleteTarget.id) {
      toast.error('This entry has no ID and cannot be deleted from here.');
      setDeleteTarget(null);
      return;
    }
    setDeleting(true);
    const { error } = await supabase
      .from('leaderboard').delete().eq('id', deleteTarget.id);
    setDeleting(false);

    if (error) {
      console.error('Delete error:', error);
      toast.error('Failed to delete. Check your permissions and try again.');
      return;
    }
    toast.success(`${deleteTarget.full_name}'s result deleted.`);
    window.dispatchEvent(new Event('pending-evals-changed'));
    setResults(prev => prev.filter(r => r.id !== deleteTarget.id));
    setDeleteTarget(null);
  };

  // How many additional programs this package allows
  const maxPrograms = selectedPackage.id === 'II' ? 1 : selectedPackage.id === 'III' ? 2 : 0;



  // Header subtitle for the pricing table
  const packageSubtitle =
    selectedPackage.id === 'custom'
      ? customSubjects.length > 0
        ? `Customized from Package III · ${customSubjects.map((s) => s.name).join(' + ')}`
        : 'Customized Program (defaults from Package III)'
    : selectedPackage.id === 'I'    ? 'Math Tutoring Only'
    : `Math Tutoring + ${
        additionalPrograms.length > 0
          ? additionalPrograms.join(' + ')
          : `${maxPrograms} Additional Program${maxPrograms > 1 ? 's' : ''}`
      } + Virtual Library`;

  // ── Custom subject helpers ─────────────────────────────────────────────────
  const addCustomSubject = () => {
    if (customSubjects.find(s => s.name === newSubjectName)) return;
    setCustomSubjects(p => [...p, { name: newSubjectName, hours: newSubjectHours }]);
  };
  const removeCustomSubject = (name: string) => setCustomSubjects(p => p.filter(s => s.name !== name));
  const updateHours = (name: string, h: number) =>
    setCustomSubjects(p => p.map(s => s.name === name ? { ...s, hours: h } : s));

  const handleSaveRecommendation = async () => {
    if (!selectedStudent || !computedPrice) return;
    if (instructorComment.length > COMMENT_MAX) {
      toast.error(`Comment exceeds ${COMMENT_MAX} characters — please shorten it.`);
      return;
    }
    setSaving(true);

    // const fmt = (s?: number | null) => s ? `${Math.floor(s / 60)}m ${s % 60}s` : '—';
    // const times = editingTimes ?? {
    //   total:   fmt(selectedStudent.total_time),
    //   math:    fmt((selectedStudent as any).math_duration),
    //   ela:     fmt((selectedStudent as any).ela_duration),
    //   science: fmt((selectedStudent as any).science_duration),
    // };

    const times = getTimes(selectedStudent, editingTimes);
    

    const payload = {
      leaderboard_id:      selectedStudent.id ? String(selectedStudent.id) : null,
      student_name:        selectedStudent.full_name,
      student_email:       selectedStudent.email,
      grade:               selectedStudent.grade,
      gender:              selectedStudent.gender ?? null,
      math_score:          selectedStudent.math_score,
      ela_score:           selectedStudent.ela_score,
      science_score:       selectedStudent.science_score,
      overall_score:       selectedStudent.overall_score,
      times,
      package_id:          selectedPackage.id,
      package_label:       selectedPackage.id === 'custom' ? 'Custom Package' : selectedPackage.label,
      hours_per_week:      selectedPackage.id === 'custom' ? customWeeklyHours : selectedPackage.hoursPerWeek,
      custom_subjects:     selectedPackage.id === 'custom' ? customSubjects : [],
      additional_programs: selectedPackage.id !== 'custom' ? additionalPrograms : [],
      default_sessions:    defaultSessions,
      sessions:            computedPrice.sessions,
      adjuster,
      parent_budget:       parentBudget,
      custom_std_rate:     customStdRate,
      computed_price:      computedPrice,
      instructor_name:     instructorName || null,
      instructor_comment:  instructorComment || null,
      updated_at:          new Date().toISOString(),
    };

    const { error } = editingRecId
      ? await supabase.from('completed_recommendations').update(payload).eq('id', editingRecId)
      : await supabase.from('completed_recommendations').insert([payload]);

    setSaving(false);
    if (error) { console.error(error); toast.error('Failed to save recommendation.'); return; }

    toast.success(editingRecId ? 'Recommendation updated!' : 'Recommendation saved!');
    window.dispatchEvent(new Event('pending-evals-changed'));
    if (selectedStudent.id) setCompletedIds(prev => new Set(prev).add(String(selectedStudent.id)));
    setSelectedStudent(null);

    if (editingRecId) {
      setEditingRecId(null); setEditingTimes(null);
      router.push('/admin/dashboard/completed-recommendations');
    }
  };


  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-[#7FB509] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 overflow-x-hidden">

      <PageHeader
        title="Results & Recommendations"
        subtitle="View student results, learning categories, and generate personalised programme recommendations."
      />

      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-gray-400 mb-2">
          Learning categories
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {categoryCounts.map((c) => {
            const active = catFilter === c.name;
            return (
              <button
                key={c.name}
                type="button"
                onClick={() => setCatFilter(active ? 'All Categories' : c.name)}
                className={`${cardClass} ${cardHoverClass} relative overflow-hidden p-4 text-left cursor-pointer ${
                  active ? 'ring-2 ring-[#7FB509]/50 border-[#cfe39a]' : ''
                }`}
              >
                <div
                  className="absolute left-0 top-0 bottom-0 w-1 rounded-l-2xl"
                  style={{ backgroundColor: CAT_ACCENT[c.name] }}
                />
                <p className={`text-[11px] font-bold uppercase tracking-wide ${c.color}`}>{c.name}</p>
                <p className="text-2xl font-extrabold text-[#1a2e05] mt-1">{c.count}</p>
                <p className="text-[11px] text-gray-400 mt-0.5">{c.range} · students</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <input
            type="text"
            placeholder="Search by name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 text-sm border border-[#e4ebe0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#7FB509]/25 bg-white shadow-sm"
          />
          <svg
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>
        <select
          value={gradeFilter}
          onChange={(e) => setGradeFilter(e.target.value)}
          className="px-3 py-2.5 text-sm border border-[#e4ebe0] rounded-xl bg-white focus:outline-none cursor-pointer shadow-sm"
        >
          {allGrades.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-3 py-2.5 text-sm border border-[#e4ebe0] rounded-xl bg-white focus:outline-none cursor-pointer shadow-sm"
        >
          {['All Categories', ...LEARNING_CATEGORIES.map((c) => c.name)].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <span className="hidden sm:flex items-center text-xs text-gray-400 whitespace-nowrap">
          {filtered.length} results
        </span>
      </div>

      <div className={`${cardClass} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-[#f7faf5] border-b border-[#eef2ea]">
                {['#', 'STUDENT', 'GRADE', 'OVERALL', 'MATH', 'ELA', 'SCIENCE', 'CATEGORY', 'SUGGESTED', 'ACTIONS'].map(
                  (h) => (
                    <th
                      key={h}
                      className="px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wider text-gray-400 whitespace-nowrap"
                    >
                      {h}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="text-center py-12 text-gray-400 text-sm">
                    No results found
                  </td>
                </tr>
              ) : (
                filtered.map((r, idx) => {
                  const cat = getLearningCategory(r.overall_score);
                  const sugg = getSuggestedPackage({
                    math: r.math_score,
                    ela: r.ela_score,
                    science: r.science_score,
                  });
                  const stripe = idx % 2 === 0 ? 'bg-white' : 'bg-[#f9fbf7]';
                  return (
                    <tr
                      key={r.id ?? idx}
                      onClick={() => setActionsTarget(r)}
                      className={`${stripe} border-b border-[#eef2ea] hover:bg-[#eef8d4]/35 transition-colors cursor-pointer`}
                    >
                      <td className="px-4 py-3 text-gray-400 text-xs">{idx + 1}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="w-8 h-8 rounded-xl text-xs font-bold flex items-center justify-center flex-shrink-0 text-white"
                            style={{ backgroundColor: CAT_ACCENT[cat.name] }}
                          >
                            {r.full_name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-semibold text-[#1a2e05] text-sm truncate max-w-[140px]">
                              {r.full_name}
                            </p>
                            <p className="text-xs text-gray-400 truncate max-w-[140px]">{r.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-[11px] bg-[#f0f4ec] text-gray-600 px-2 py-0.5 rounded-lg font-medium">
                          {r.grade}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-bold text-[#1a2e05]">
                        {Math.round(r.overall_score)}%
                      </td>
                      <td className="px-4 py-3">
                        <ScorePill value={r.math_score} />
                      </td>
                      <td className="px-4 py-3">
                        <ScorePill value={r.ela_score} />
                      </td>
                      <td className="px-4 py-3">
                        <ScorePill value={r.science_score} />
                      </td>
                      <td className="px-4 py-3">
                        <CategoryBadge cat={cat} />
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs bg-blue-50 text-blue-700 font-semibold px-2 py-0.5 rounded-full ring-1 ring-blue-100">
                          {sugg.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActionsTarget(r);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#e4ebe0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1a2e05] hover:bg-[#f7faf5] hover:border-[#cfd9c8] cursor-pointer transition-colors"
                        >
                          Actions
                          <svg className="w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                          </svg>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Actions modal */}
      {actionsTarget && (() => {
        const row = actionsTarget;
        const cat = getLearningCategory(row.overall_score);
        const sugg = getSuggestedPackage({
          math: row.math_score,
          ela: row.ela_score,
          science: row.science_score,
        });
        const actions = [
          {
            key: 'view',
            title: 'View Test Result',
            desc: 'Topic breakdown and question review',
            icon: '📊',
            tone: 'bg-[#eef8d4] border-[#d8e8b8] hover:bg-[#e4f3b8]',
            onClick: () => {
              setActionsTarget(null);
              if (row.id) router.push(`/admin/dashboard/results/${row.id}`);
              else toast.error('This result has no saved id yet.');
            },
          },
          {
            key: 'recommend',
            title: 'Recommend',
            desc: 'Create or update a programme recommendation',
            icon: '📄',
            tone: 'bg-sky-50 border-sky-100 hover:bg-sky-100',
            onClick: () => {
              openModal(row);
              setActionsTarget(null);
            },
          },
          {
            key: 'delete',
            title: 'Delete',
            desc: 'Permanently remove this result',
            icon: '🗑️',
            tone: 'bg-rose-50 border-rose-100 hover:bg-rose-100',
            danger: true,
            onClick: () => {
              setDeleteTarget(row);
              setActionsTarget(null);
            },
          },
        ] as const;

        return (
          <div
            className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm"
            onClick={() => setActionsTarget(null)}
          >
            <div
              className="bg-white w-full sm:max-w-md sm:rounded-3xl rounded-t-3xl shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 pt-5 pb-4 border-b border-[#eef2ea]">
                <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-gray-200 sm:hidden" />
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className="w-11 h-11 rounded-2xl text-sm font-bold flex items-center justify-center text-white flex-shrink-0"
                      style={{ backgroundColor: CAT_ACCENT[cat.name] }}
                    >
                      {row.full_name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-gray-400">
                        Result actions
                      </p>
                      <h2 className="text-lg font-bold text-[#1a2e05] truncate">{row.full_name}</h2>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${cat.bgColor} ${cat.color}`}>
                          {cat.name}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#f0f4ec] text-gray-600">
                          {row.grade}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                          {sugg.label}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e8f5c0] text-[#3a5a09]">
                          {Math.round(row.overall_score)}%
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActionsTarget(null)}
                    className="w-8 h-8 rounded-full hover:bg-gray-100 text-gray-400 cursor-pointer flex items-center justify-center flex-shrink-0"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="p-4 space-y-2.5">
                {actions.map((a) => (
                  <button
                    key={a.key}
                    type="button"
                    onClick={a.onClick}
                    className={`w-full flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-left cursor-pointer transition-all ${a.tone}`}
                  >
                    <span className="text-xl leading-none mt-0.5">{a.icon}</span>
                    <span className="min-w-0">
                      <span
                        className={`block text-sm font-bold ${
                          'danger' in a && a.danger ? 'text-rose-700' : 'text-[#1a2e05]'
                        }`}
                      >
                        {a.title}
                      </span>
                      <span className="block text-xs text-gray-500 mt-0.5">{a.desc}</span>
                    </span>
                  </button>
                ))}
              </div>

              <div className="px-4 pb-5">
                <button
                  type="button"
                  onClick={() => setActionsTarget(null)}
                  className="w-full py-2.5 rounded-xl border border-[#e4ebe0] text-sm font-semibold text-gray-600 hover:bg-[#f7faf5] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ══════════ DELETE CONFIRMATION MODAL ══════════ */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-6 text-center">
            <div className="w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-4">
              <svg className="w-7 h-7 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M12 9v3.75m0 3.75h.008M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-1.5">Delete this result?</h3>
            <p className="text-sm text-gray-500 mb-1">
              You're about to permanently delete
              <span className="font-semibold text-gray-800"> {deleteTarget.full_name}</span>'s
              result ({deleteTarget.grade} · {Math.round(deleteTarget.overall_score)}%).
            </p>
            <p className="text-xs text-red-500 font-medium mb-5">This action cannot be undone.</p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2.5 border border-gray-200 text-gray-600 text-sm font-semibold rounded-xl hover:bg-gray-50 cursor-pointer transition-colors">
                Cancel
              </button>
              <button onClick={handleDelete} disabled={deleting}
                className="flex-1 py-2.5 bg-red-500 hover:bg-red-600 text-white text-sm font-bold rounded-xl cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed">
                {deleting ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}


      {/* ══════════════════════════ MODAL ══════════════════════════ */}
      {selectedStudent && (() => {
        const cat = getLearningCategory(selectedStudent.overall_score);
         const times = getTimes(selectedStudent, editingTimes);   // ← add
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[94vh] overflow-y-auto">

              {/* Modal header */}
              <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-gray-100 sticky top-0 bg-white rounded-t-3xl z-10">
                <div>
                  <h2 className="text-lg font-bold text-gray-900">Program Recommendation</h2>
                  <p className="text-sm text-gray-400 mt-0.5">{selectedStudent.full_name} · {selectedStudent.grade}</p>
                </div>
                <button onClick={() => { setSelectedStudent(null); setEditingRecId(null); setEditingTimes(null); }}
                  className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 cursor-pointer text-gray-400 text-lg">✕</button>
              </div>

              <div className="px-6 py-5 space-y-5">

               

                {/* Score summary — score + time spent per section */}
                <div className="grid grid-cols-4 gap-3">
                  {[
                    {
                      label: 'Overall', val: `${Math.round(selectedStudent.overall_score)}%`,
                      timeLabel: 'Total time', time: times.total
                    },
                    {
                      label: 'Math', val: selectedStudent.math_score != null ? `${Math.round(selectedStudent.math_score)}%` : '—',
                      timeLabel: 'Math time', time: times.math
                    },
                    {
                      label: 'ELA', val: selectedStudent.ela_score != null ? `${Math.round(selectedStudent.ela_score)}%` : '—',
                      timeLabel: 'ELA time', time: times.ela
                    },
                    {
                      label: 'Science', val: selectedStudent.science_score != null ? `${Math.round(selectedStudent.science_score)}%` : '—',
                      timeLabel: 'Sci time', time: times.science
                    },
                  ].map(({ label, val, timeLabel, time }) => (
                    <div key={label} className="bg-gray-50 rounded-xl p-3 text-center">
                      <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">{label}</p>
                      <p className="text-lg font-bold text-gray-900">{val}</p>
                      <div className="mt-2 pt-2 border-t border-gray-200/70">
                        <p className="text-[10px] uppercase tracking-wide text-gray-400">{timeLabel}</p>
                        <p className="text-xs font-semibold text-gray-700">{time}</p>
                      </div>
                    </div>
                  ))}
                </div>


                {/* Category + suggestion */}
                <div className="flex items-center gap-3 bg-gray-50 rounded-xl p-3 flex-wrap">
                  <div>
                    <p className="text-xs text-gray-400 mb-1">Learning Category</p>
                    <CategoryBadge cat={cat} />
                  </div>
                  <div className="w-px h-8 bg-gray-200 hidden sm:block" />
                  <div>
                    <p className="text-xs text-gray-400 mb-1">System Suggestion 💡</p>
                    <span className="text-sm font-semibold text-blue-700">
                      {getSuggestedPackage({ math: selectedStudent.math_score, ela: selectedStudent.ela_score, science: selectedStudent.science_score }).label}
                    </span>
                  </div>
                  {pricingTable && (
                    <>
                      <div className="w-px h-8 bg-gray-200 hidden sm:block" />
                      <div>
                        <p className="text-xs text-gray-400 mb-1">Rate Table</p>
                        <span className="text-xs font-semibold text-gray-600 bg-gray-100 px-2 py-0.5 rounded-full">{cat.name} rates applied</span>
                      </div>
                    </>
                  )}
                </div>

                {/* Package selector */}
                <div>
                  <p className="text-sm font-semibold text-gray-700 mb-2">Select Package</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {PACKAGES.map(pkg => (
                      <button key={pkg.id}
                        onClick={() => handlePackageChange(pkg)}
                        className={`p-3 rounded-xl border text-left cursor-pointer transition-all
                          ${selectedPackage.id === pkg.id
                            ? 'bg-[#1a2e05] text-white border-[#1a2e05] shadow-sm'
                            : 'bg-white text-gray-700 border-gray-200 hover:border-green-400'}`}>
                        <p className="font-bold text-sm">{pkg.label}</p>
                        <p className={`text-xs mt-0.5 ${selectedPackage.id === pkg.id ? 'text-green-300' : 'text-gray-400'}`}>
                          {pkg.id === 'custom'
                            ? customWeeklyHours > 0
                              ? `${customWeeklyHours}hrs/wk · ${customMonthlyHours}hrs/mo`
                              : 'Build your own'
                            : `${(pkg.hoursPerWeek ?? 0) * 4}hrs/month`}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>



                {/* ── Additional program picker (Package II / III) ── */}
               {/* ── Additional program picker (Package II / III) ── */}
                {maxPrograms > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-sm font-semibold text-gray-700">
                        Select {maxPrograms} Additional Program{maxPrograms > 1 ? 's' : ''}
                      </p>
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full
                        ${additionalPrograms.length === maxPrograms
                          ? 'bg-green-100 text-green-700' : 'bg-yellow-50 text-yellow-700'}`}>
                        {additionalPrograms.length} / {maxPrograms} selected
                      </span>
                    </div>

                    {/* Dropdown + Add row (hidden once slots are full) */}
                    {additionalPrograms.length < maxPrograms && (
                      <div className="flex gap-2 flex-wrap mb-2">
                        <select value={newProgram} onChange={e => setNewProgram(e.target.value)}
                          className="flex-1 min-w-[180px] px-3 py-2 text-sm border border-gray-200 rounded-xl bg-white cursor-pointer focus:outline-none focus:ring-2 focus:ring-green-500/20">
                          <option value="">Select a program…</option>
                          {ADDITIONAL_PROGRAMS
                            .filter(p => !additionalPrograms.includes(p))
                            .map(p => <option key={p} value={p}>{p}</option>)}
                          <option value="__other__">Other (type manually)…</option>
                        </select>

                        {newProgram === '__other__' ? (
                          <input type="text" value={customProgramText}
                            onChange={e => setCustomProgramText(e.target.value)}
                            placeholder="Type program name"
                            className="flex-1 min-w-[150px] px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500/20" />
                        ) : null}

                        <button
                          onClick={() => {
                            const value = newProgram === '__other__' ? customProgramText.trim() : newProgram;
                            if (!value) return;
                            if (additionalPrograms.includes(value)) { toast.error('Already added.'); return; }
                            if (additionalPrograms.length >= maxPrograms) return;
                            setAdditionalPrograms(prev => [...prev, value]);
                            setNewProgram(''); setCustomProgramText('');
                          }}
                          className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-semibold rounded-xl cursor-pointer transition-colors">
                          + Add
                        </button>
                      </div>
                    )}

                    {/* Selected programs list */}
                    {additionalPrograms.length > 0 ? (
                      <div className="space-y-2">
                        {additionalPrograms.map(prog => (
                          <div key={prog} className="flex items-center gap-3 bg-white rounded-xl px-3 py-2 border border-gray-100">
                            <span className="flex-1 text-sm font-medium text-gray-800">{prog}</span>
                            <button onClick={() => setAdditionalPrograms(prev => prev.filter(p => p !== prog))}
                              className="text-red-400 hover:text-red-600 cursor-pointer">✕</button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-gray-400 italic">No programs added yet.</p>
                    )}

                    {additionalPrograms.length < maxPrograms && additionalPrograms.length > 0 && (
                      <p className="text-xs text-gray-400 mt-1.5">
                        Choose {maxPrograms - additionalPrograms.length} more to include on the report.
                      </p>
                    )}
                  </div>
                )}



                {/* ── Standard packages ── */}
                {selectedPackage.id !== 'custom' && pricingTable && computedPrice && (
                  <>
                    {/* Reference cards */}
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                        Pricing Reference — {cat.name} rates
                      </p>
                      <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        {[
                          { label: 'Package I (8hrs)',    pp: pricingTable.packageI   },
                          { label: 'Package II (16hrs)',  pp: pricingTable.packageII  },
                          { label: 'Package III (20hrs)', pp: pricingTable.packageIII },
                        ].map(({ label, pp }, i) => {
                          const isActive =
                            (selectedPackage.id === 'I'   && i === 0) ||
                            (selectedPackage.id === 'II'  && i === 1) ||
                            (selectedPackage.id === 'III' && i === 2);
                          const refSessions = Math.max(1, pp.monthlyHours + sessionDelta);
                          const smRate = pp.standardHourlyRate + adjuster;
                          const smFee  = Math.round(smRate * refSessions);
                          return (
                            <div key={label} className={`rounded-xl p-2 border ${isActive ? 'border-green-500 bg-green-50' : 'border-gray-100 bg-gray-50'}`}>
                              <p className={`font-bold mb-1 ${isActive ? 'text-green-700' : 'text-gray-600'}`}>{label}</p>
                              <p className="text-gray-500">Std: <span className="font-semibold text-gray-700">${pp.standardHourlyRate}/hr</span></p>
                              <p className="text-green-600">SM: <span className="font-semibold">${smRate}/hr</span></p>
                              <p className="text-gray-400 mt-1">
                                ${pp.standardMonthlyFee}/mo → <span className="text-green-600 font-semibold">${smFee}/mo</span>
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Full breakdown */}
                    <PriceCard
                     packageSubtitle={packageSubtitle}
                      price={computedPrice}
                      packageLabel={selectedPackage.label}
                      adjuster={adjuster}
                      onAdjusterChange={setAdjuster}
                      sessionDelta={sessionDelta}
                      onSessionDeltaChange={setSessionDelta}
                      defaultSessions={defaultSessions}
                      parentBudget={parentBudget}
                      onParentBudgetChange={setParentBudget}
                    />
                  </>
                )}

                {/* ── Custom package ── */}
                {selectedPackage.id === 'custom' && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-[#d8e8b8] bg-[#f7fbe9] px-3 py-2 text-xs text-[#3a5a09]">
                      <span className="font-bold">Defaults from Package III</span>
                      {' — '}
                      {pricingTable
                        ? `${pricingTable.packageIII.monthlyHours}hrs/month · $${pricingTable.packageIII.standardHourlyRate}/hr standard rate`
                        : '5hrs/week · 20hrs/month'}
                      . Edit subjects and rates freely below.
                    </div>
                    <div className="bg-blue-50 border border-blue-100 rounded-2xl p-4 space-y-3">
                      <p className="text-sm font-semibold text-gray-700">Set Pricing for Custom Package</p>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs text-gray-500 mb-1 block">Standard Hourly Rate ($)</label>
                          <input type="number" min={30} max={200} step={0.5} value={customStdRate}
                            onChange={e => setCustomStdRate(parseFloat(e.target.value))}
                            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500/20 bg-white" />
                          <p className="text-xs text-green-600 mt-1">
                            SM rate: ${computedPrice ? computedPrice.smHourlyRate.toFixed(2) : (customStdRate + adjuster).toFixed(2)}/hr
                          </p>
                        </div>
                        <div>
                          <label className="text-xs text-gray-500 mb-1 block">Monthly Hours (auto)</label>
                          <div className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl bg-gray-50 text-gray-700 font-semibold">
                            {customMonthlyHours > 0
                              ? `${customMonthlyHours} hrs/month`
                              : <span className="text-gray-400 font-normal">Add subjects below</span>}
                          </div>
                          {customWeeklyHours > 0 && (
                            <p className="text-xs text-gray-400 mt-1">{customWeeklyHours}hr/wk × 4 weeks</p>
                          )}
                        </div>
                      </div>
                      {computedPrice && (
                        <div className="bg-white rounded-xl p-3 border border-blue-100 text-xs grid grid-cols-2 gap-2">
                          <div><span className="text-gray-400">Standard monthly:</span> <span className="font-bold text-gray-700">${computedPrice.standardMonthlyFee}</span></div>
                          <div><span className="text-gray-400">SM monthly:</span> <span className="font-bold text-green-700">${computedPrice.smMonthlyFee}</span></div>
                          <div><span className="text-gray-400">Bi-weekly:</span> <span className="font-bold text-green-700">${computedPrice.smBiweekly.toFixed(1)}</span></div>
                          <div><span className="text-gray-400">Savings:</span> <span className="font-bold text-green-700">{computedPrice.savingsPercent}%</span></div>
                        </div>
                      )}
                    </div>

                    {/* Custom PriceCard with all adjusters */}
                    {computedPrice && (
                      <PriceCard
                        price={computedPrice}
                        packageLabel="Custom Package"
                        adjuster={adjuster}
                        onAdjusterChange={setAdjuster}
                        sessionDelta={sessionDelta}
                        onSessionDeltaChange={setSessionDelta}
                        defaultSessions={customMonthlyHours}
                        parentBudget={parentBudget}
                        onParentBudgetChange={setParentBudget}
                        packageSubtitle={packageSubtitle}
                      />
                    )}

                    {/* Subject builder */}
                    <div className="border border-dashed border-green-300 rounded-2xl p-4 space-y-3 bg-green-50/30">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold text-gray-700">Build Subject List</p>
                        {customWeeklyHours > 0 && (
                          <span className="text-xs font-bold text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
                            {customWeeklyHours}hr/wk → {customMonthlyHours}hrs/month
                          </span>
                        )}
                      </div>
                      <div className="flex gap-2 flex-wrap">
                        <select value={newSubjectName} onChange={e => setNewSubjectName(e.target.value)}
                          className="flex-1 min-w-[150px] px-3 py-2 text-sm border border-gray-200 rounded-xl bg-white cursor-pointer focus:outline-none">
                          {CUSTOM_PACKAGE_SUBJECTS.map(s => <option key={s.name}>{s.name}</option>)}
                        </select>
                        <div className="flex items-center gap-1.5">
                          <input type="number" min={0} max={10} step={1} value={newSubjectHours}
                            onChange={e => setNewSubjectHours(parseFloat(e.target.value))}
                            className="w-14 px-2 py-2 text-sm border border-gray-200 rounded-xl text-center" />
                          <span className="text-xs text-gray-400">hr/wk</span>
                        </div>
                        <button onClick={addCustomSubject}
                          className="px-4 py-2 bg-green-600 text-white text-sm font-semibold rounded-xl cursor-pointer hover:bg-green-700 transition-colors">
                          + Add
                        </button>
                      </div>
                      {customSubjects.length > 0 ? (
                        <div className="space-y-2">
                          {customSubjects.map(s => (
                            <div key={s.name} className="flex items-center gap-3 bg-white rounded-xl px-3 py-2 border border-gray-100">
                              <span className="flex-1 text-sm font-medium text-gray-800">{s.name}</span>
                              <input type="number" min={0.5} max={10} step={0.5} value={s.hours}
                                onChange={e => updateHours(s.name, parseFloat(e.target.value))}
                                className="w-14 px-2 py-1 text-sm border border-gray-200 rounded-lg text-center" />
                              <span className="text-xs text-gray-400">hr/wk</span>
                              <button onClick={() => removeCustomSubject(s.name)}
                                className="text-red-400 hover:text-red-600 cursor-pointer">✕</button>
                            </div>
                          ))}
                          <p className="text-xs text-gray-500 pt-1">
                            Total: <strong>{customWeeklyHours}hrs/week</strong>
                            <span className="text-gray-400 ml-2">→ <strong className="text-green-700">{customMonthlyHours}hrs/month</strong> (auto)</span>
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs text-gray-400 italic">No subjects added yet.</p>
                      )}
                    </div>
                  </div>
                )}

                {/* Evaluator's comment — max 2500 chars for clean PDF rendering */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-sm font-semibold text-gray-700">
                      Evaluator's Comment <span className="text-gray-400 font-normal text-xs">(optional)</span>
                    </label>
                    <span className={`text-xs ${instructorComment.length >= COMMENT_MAX ? 'text-red-500 font-semibold' : 'text-gray-400'}`}>
                      {instructorComment.length.toLocaleString()} / {COMMENT_MAX.toLocaleString()}
                    </span>
                  </div>
                  <textarea
                    value={instructorComment}
                    onChange={e => setInstructorComment(e.target.value.slice(0, COMMENT_MAX))}
                    maxLength={COMMENT_MAX}
                    placeholder="Add any personalised notes or comments for the student and parent..."
                    rows={3}
                    className="w-full px-4 py-2.5 text-sm border border-gray-200 rounded-xl
               focus:outline-none focus:ring-2 focus:ring-green-500/20 focus:border-green-500
               resize-none placeholder:text-gray-400"
                  />
                </div>

                {/* Instructor name */}
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1.5">Evaluator's Name</label>
                  <input type="text" value={instructorName} required onChange={e => setInstructorName(e.target.value)}
                    placeholder="e.g. Mr. James Osei"
                    className="w-full px-4 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500/20 focus:border-green-500" />
                </div>

                {/* Actions */}
                <div className="flex gap-3 pt-2">
                  <button onClick={() => { setSelectedStudent(null); setEditingRecId(null); setEditingTimes(null); }}
                    className="flex-1 py-3 border border-gray-200 text-gray-600 text-sm font-semibold rounded-xl hover:bg-gray-50 cursor-pointer transition-colors">
                    Cancel
                  </button>
                  <button onClick={handleSaveRecommendation}
                    disabled={saving || (selectedPackage.id === 'custom' && customSubjects.length === 0) || instructorComment.length > COMMENT_MAX}
                    className="flex-[2] py-3 bg-[#1a2e05] hover:bg-[#2a4a09] text-white text-sm font-bold rounded-xl cursor-pointer transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed">
                    {saving ? 'Saving...' : editingRecId ? '💾 Update Recommendation' : '💾 Save Recommendation'}
                  </button>
                </div>

              </div>
            </div>
          </div>
        );
      })()}


    </div>
  );
}