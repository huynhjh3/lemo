import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { severelyStalledCompanies } from "../lib/helpers.js";
import * as companiesApi from "../lib/api/companies.js";
import * as tasksApi from "../lib/api/tasks.js";
import * as profilesApi from "../lib/api/profiles.js";
import * as activityApi from "../lib/api/activity.js";
import * as revenueCsvApi from "../lib/api/revenueCsv.js";
import * as adminUsersApi from "../lib/api/adminUsers.js";
import * as showroomBookingsApi from "../lib/api/showroomBookings.js";
import * as notesApi from "../lib/api/notes.js";
import * as regionColorsApi from "../lib/api/regionColors.js";
import { transformCompany, transformTask, transformActivityEntry, transformShowroomBooking, transformNote } from "../lib/transform.js";
import { subscribeToTables } from "../lib/realtime.js";

// Every table any of the fetches below reads from — a change to any of
// them (by anyone, not just this browser tab) should trigger a refetch so
// the UI updates without a manual reload.
const REALTIME_TABLES = [
  "companies", "contacts", "outlets", "devices", "tasks", "profiles",
  "activity_log", "showroom_bookings", "notes", "note_reads", "note_comments",
  "communications_log", "pre_install_checklists", "revenue_csv_uploads",
  "revenue_entries", "device_usage_uploads", "master_admin_approvals",
  "region_colors",
];

export function useCrmData() {
  const { session } = useAuth();
  const [companies, setCompanies] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [showroomBookings, setShowroomBookings] = useState([]);
  const [notes, setNotes] = useState([]);
  const [regionColors, setRegionColors] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [rawCompanies, rawTasks, rawProfiles, rawActivity, rawBookings, rawNotes, rawRegionColors] = await Promise.all([
        companiesApi.fetchCompanies(),
        tasksApi.fetchTasks(),
        profilesApi.fetchProfiles(),
        activityApi.fetchRecentActivity(),
        showroomBookingsApi.fetchShowroomBookings(),
        notesApi.fetchNotes(),
        regionColorsApi.fetchRegionColors(),
      ]);
      setCompanies(rawCompanies.map(transformCompany));
      setTasks(rawTasks.map(transformTask));
      setProfiles(rawProfiles);
      setRecentActivity(rawActivity.map(transformActivityEntry));
      setShowroomBookings(rawBookings.map(transformShowroomBooking));
      setNotes(rawNotes.map(transformNote));
      setRegionColors(Object.fromEntries(rawRegionColors.map((r) => [r.region, r.color])));
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Keyed on the user id, not the session object — see AuthContext.jsx for why:
  // Supabase swaps in a new session object (same user) on every background
  // token refresh, which would otherwise trigger a needless full refetch here.
  const userId = session?.user?.id;
  useEffect(() => {
    if (userId) refresh();
  }, [userId, refresh]);

  useEffect(() => {
    if (!userId) return;
    return subscribeToTables("crm-data", REALTIME_TABLES, refresh);
  }, [userId, refresh]);

  // "The CRM works for itself" — a deal stalled 3x past typical with real
  // silence gets moved to Stay in Contact automatically instead of
  // rotting in an active stage until someone notices (severelyStalled-
  // Companies, helpers.js). No server-side schedule for this yet, so it
  // only runs while someone actually has the app open — the ref just
  // stops this browser tab from re-attempting the same company on every
  // refresh before its write has round-tripped; companies_update's own
  // RLS scoping (owner/region/rep) means a session that can't write a
  // given company simply has that one write rejected and un-marked, left
  // for whichever session actually can.
  const autoStalledAttempted = useRef(new Set());
  // Switched OFF on purpose (Justin doesn't want deals moving on their own yet).
  // Flip to true to turn the silent-deal auto-move back on.
  const AUTO_STALL_ENABLED = false;
  useEffect(() => {
    if (!AUTO_STALL_ENABLED || companies.length === 0) return;
    const candidates = severelyStalledCompanies(companies).filter((c) => !autoStalledAttempted.current.has(c.id));
    if (candidates.length === 0) return;
    candidates.forEach((c) => autoStalledAttempted.current.add(c.id));
    (async () => {
      const results = await Promise.allSettled(candidates.map((c) => (
        companiesApi.updateCompany(c.id, { stage: "Stay in Contact", auto_stalled_at: new Date().toISOString() })
      )));
      results.forEach((r, i) => {
        if (r.status === "rejected") autoStalledAttempted.current.delete(candidates[i].id);
      });
      if (results.some((r) => r.status === "fulfilled")) refresh();
    })();
  }, [companies, refresh]);

  function withRefresh(fn) {
    return async (...args) => {
      const result = await fn(...args);
      await refresh();
      return result;
    };
  }

  return {
    companies,
    tasks,
    profiles,
    recentActivity,
    showroomBookings,
    notes,
    regionColors,
    loading,
    error,
    refresh,
    createCompany: withRefresh(companiesApi.createCompany),
    updateCompany: withRefresh(companiesApi.updateCompany),
    deleteCompany: withRefresh(companiesApi.deleteCompany),
    confirmAssignments: withRefresh(companiesApi.confirmAssignments),
    createContact: withRefresh(companiesApi.createContact),
    updateContact: withRefresh(companiesApi.updateContact),
    deleteContact: withRefresh(companiesApi.deleteContact),
    createOutlet: withRefresh(companiesApi.createOutlet),
    updateOutlet: withRefresh(companiesApi.updateOutlet),
    deleteOutlet: withRefresh(companiesApi.deleteOutlet),
    createDevice: withRefresh(companiesApi.createDevice),
    updateDevice: withRefresh(companiesApi.updateDevice),
    deleteDevice: withRefresh(companiesApi.deleteDevice),
    addCommunicationLogEntry: withRefresh(companiesApi.addCommunicationLogEntry),
    updateCommunicationLogEntry: withRefresh(companiesApi.updateCommunicationLogEntry),
    deleteCommunicationLogEntry: withRefresh(companiesApi.deleteCommunicationLogEntry),
    deleteActivity: withRefresh(companiesApi.deleteActivity),
    addRevenueEntry: withRefresh(companiesApi.addRevenueEntry),
    createTask: withRefresh(tasksApi.createTask),
    completeTask: withRefresh(tasksApi.completeTask),
    updateTask: withRefresh(tasksApi.updateTask),
    deleteTask: withRefresh(tasksApi.deleteTask),
    upsertPreInstallChecklist: withRefresh(tasksApi.upsertPreInstallChecklist),
    completePreInstallChecklist: withRefresh(tasksApi.completePreInstallChecklist),
    submitPreInstallChecklistForInstall: withRefresh(tasksApi.submitPreInstallChecklistForInstall),
    approvePreInstallChecklist: withRefresh(tasksApi.approvePreInstallChecklist),
    bypassPreInstallChecklist: withRefresh(tasksApi.bypassPreInstallChecklist),
    undoBypassPreInstallChecklist: withRefresh(tasksApi.undoBypassPreInstallChecklist),
    uploadCsvRevenue: withRefresh(revenueCsvApi.upsertCsvRevenue),
    createShowroomBooking: withRefresh(showroomBookingsApi.createShowroomBooking),
    deleteShowroomBooking: withRefresh(showroomBookingsApi.deleteShowroomBooking),
    createUser: withRefresh(adminUsersApi.createUser),
    deleteUser: withRefresh(adminUsersApi.deleteUser),
    createNote: withRefresh(notesApi.createNote),
    deleteNote: withRefresh(notesApi.deleteNote),
    markNoteRead: withRefresh(notesApi.markNoteRead),
    createNoteComment: withRefresh(notesApi.createNoteComment),
    deleteNoteComment: withRefresh(notesApi.deleteNoteComment),
    upsertRegionColor: withRefresh(regionColorsApi.upsertRegionColor),
    deleteRegionColor: withRefresh(regionColorsApi.deleteRegionColor),
  };
}
