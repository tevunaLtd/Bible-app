import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import {
  randomUUID,
  randomBytes,
  createHash,
  timingSafeEqual,
} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { db, initDatabase } from "./db.mjs";
import { generateRecurrenceDates, normalizeRecurrenceRule } from "../src/lib/recurrence.js";
import {
  applyWorkspaceContext,
  authUserFromRequest,
  createWebSession,
  hashRefreshToken,
  newId,
  newRefreshToken,
  issueMobileAccessToken,
  issueToken,
  passwordHash,
  passwordMatches,
  requireAuth,
  requireSuperAdmin,
  userWithProfile,
} from "./auth.mjs";
import {
  decryptSecret,
  encryptSecret,
  encryptionConfigured,
  generateEncryptionKey,
  persistEncryptionKey,
  stripeClient,
  stripeConfig,
  transcriptionConfig,
} from "./stripe.mjs";
import {
  mailConfigured,
  publicAppUrl,
  sendAdminInvitation,
  sendEmailOtp,
  sendEmailVerification,
  sendPasswordReset,
} from "./mailer.mjs";

dotenv.config();

const app = express();
const MEDIA_ROOT =
  process.env.MEDIA_STORAGE_PATH || path.resolve("storage/media");
const configuredCorsOrigins = [
  ...String(
    process.env.CORS_ORIGINS || process.env.PUBLIC_APP_URL || "",
  )
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),
  ...(process.env.NODE_ENV !== "production"
    ? [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
      ]
    : []),
].filter((origin, index, origins) => origins.indexOf(origin) === index);
app.use(
  cors({
    origin: (origin, callback) => {
      if (
        !origin ||
        !configuredCorsOrigins.length ||
        configuredCorsOrigins.includes(origin)
      )
        return callback(null, true);
      return callback(new Error("Origin is not permitted by CORS"));
    },
    credentials: true,
  }),
);
app.use("/api/stripe/webhook", express.raw({ type: "application/json" }));
app.use(express.json({ limit: "2mb" }));

const TABLE_COLUMNS = {
  users: [
    "id",
    "email",
    "phone",
    "country",
    "region",
    "city",
    "address",
    "email_confirmed_at",
    "account_status",
    "last_login_at",
    "created_at",
  ],
  onboarding_purposes: [
    "id",
    "user_id",
    "purpose",
    "status",
    "workspace_type",
    "workspace_id",
    "metadata_json",
    "started_at",
    "completed_at",
    "created_at",
    "updated_at",
  ],
  personal_workspaces: [
    "id",
    "user_id",
    "name",
    "workspace_type",
    "status",
    "created_at",
    "updated_at",
  ],
  voice_songs: [
    "id", "personal_workspace_id", "church_id", "organisation_id", "created_by", "is_global",
    "title", "alternative_title", "first_line", "artist", "tune_name", "hymn_number", "song_type", "language_code",
    "musical_key", "bpm", "tags_json", "copyright_info", "copyright_owner", "copyright_notice", "licence_info", "ccli_song_number", "rights_status",
    "source_attribution", "presentation_preferences", "status", "created_at", "updated_at",
  ],
  voice_song_sections: [
    "id", "song_id", "section_type", "label", "lyrics", "sort_order", "created_at", "updated_at",
  ],
  voice_song_sequences: [
    "id", "song_id", "section_id", "sequence_index", "repeat_number", "created_at",
  ],
  voice_song_collections: [
    "id", "personal_workspace_id", "church_id", "organisation_id", "created_by", "name", "collection_type",
    "description", "language_code", "is_global", "status", "created_at", "updated_at",
  ],
  voice_song_collection_items: ["collection_id", "song_id", "hymn_number", "created_at"],
  voice_song_favourites: ["user_id", "song_id", "created_at"],
  voice_song_imports: [
    "id", "personal_workspace_id", "church_id", "organisation_id", "created_by", "file_name", "format",
    "total_records", "imported_records", "duplicate_records", "invalid_records", "status", "details_json", "created_at",
  ],
  voice_presentation_themes: [
    "id", "personal_workspace_id", "church_id", "organisation_id", "created_by", "name", "description", "background_color", "text_color", "accent_color", "font_family", "font_size", "text_alignment", "reference_position", "background_url", "overlay_color", "safe_margin", "is_global", "is_default", "status", "created_at", "updated_at",
  ],
  voice_media_folders: [
    "id", "personal_workspace_id", "church_id", "organisation_id", "parent_id", "created_by", "name", "status", "created_at", "updated_at",
  ],
  voice_media_assets: [
    "id", "personal_workspace_id", "church_id", "organisation_id", "folder_id", "created_by", "is_global", "title", "description", "media_type",
    "original_filename", "storage_key", "storage_url", "mime_type", "file_size_bytes", "width", "height", "duration_seconds",
    "thumbnail_url", "source_url", "copyright_attribution", "tags_json", "presentation_config", "processing_status", "status", "is_favourite", "created_at", "updated_at",
  ],
  organizations: [
    "id",
    "name",
    "slug",
    "logo_url",
    "organization_type",
    "description",
    "country_code",
    "country",
    "region",
    "city",
    "address",
    "postal_code",
    "timezone",
    "contact_email",
    "phone",
    "website_url",
    "primary_contact_name",
    "primary_contact_email",
    "primary_contact_phone",
    "billing_currency",
    "platform_status",
    "suspended_at",
    "suspended_by",
    "created_at",
  ],
  churches: [
    "id",
    "org_id",
    "name",
    "slug",
    "logo_url",
    "description",
    "contact_email",
    "phone",
    "website_url",
    "country_code",
    "country",
    "region",
    "city",
    "address",
    "postal_code",
    "timezone",
    "billing_currency",
    "primary_color",
    "bg_color",
    "text_color",
    "default_translation",
    "anthropic_key",
    "apibible_key",
    "platform_status",
    "suspended_at",
    "suspended_by",
    "created_at",
  ],
  profiles: ["id", "org_id", "church_id", "role", "full_name", "created_at"],
  live_sessions: [
    "id",
    "church_id",
    "branch_id",
    "verse_text",
    "verse_reference",
    "translation_name",
    "verses",
    "is_cleared",
    "updated_at",
  ],
  sermons: [
    "id",
    "church_id",
    "branch_id",
    "title",
    "preacher",
    "sermon_date",
    "notes",
    "status",
    "reviewed_by",
    "reviewed_at",
    "published_at",
    "created_at",
  ],
  sermon_verses: [
    "id",
    "sermon_id",
    "reference",
    "book",
    "chapter",
    "verse_start",
    "verse_end",
    "verse_text",
    "verses",
    "translation_name",
    "displayed_at",
  ],
  sermon_media: [
    "id",
    "sermon_id",
    "church_id",
    "branch_id",
    "media_type",
    "file_name",
    "mime_type",
    "storage_url",
    "duration_seconds",
    "file_size_bytes",
    "processing_status",
    "publication_status",
    "published_at",
    "published_by",
    "notes",
    "created_by",
    "created_at",
  ],
  sermon_transcripts: [
    "id",
    "sermon_id",
    "media_id",
    "church_id",
    "branch_id",
    "transcript_text",
    "language_code",
    "source",
    "status",
    "created_by",
    "approved_by",
    "approved_at",
    "created_at",
    "updated_at",
  ],
  sermon_processing_jobs: [
    "id",
    "sermon_id",
    "transcript_id",
    "church_id",
    "branch_id",
    "job_type",
    "provider",
    "status",
    "input_json",
    "output_json",
    "error_message",
    "requested_by",
    "completed_at",
    "created_at",
  ],
  sermon_ai_outputs: [
    "id",
    "sermon_id",
    "transcript_id",
    "job_id",
    "church_id",
    "branch_id",
    "output_type",
    "content",
    "model_name",
    "status",
    "generated_by",
    "reviewed_by",
    "reviewed_at",
    "created_at",
    "updated_at",
  ],
  church_branches: [
    "id",
    "church_id",
    "name",
    "code",
    "address",
    "country_code",
    "country",
    "region",
    "city",
    "phone",
    "postal_code",
    "latitude",
    "longitude",
    "timezone",
    "contact_email",
    "discoverable",
    "is_active",
    "created_at",
  ],
  church_memberships: [
    "id",
    "church_id",
    "user_id",
    "member_id",
    "branch_id",
    "membership_role",
    "status",
    "joined_at",
  ],
  church_mobile_settings: [
    "church_id",
    "mobile_access_enabled",
    "public_discoverable",
    "self_registration_enabled",
    "existing_activation_enabled",
    "visitor_registration_enabled",
    "membership_approval_mode",
    "branch_selection_mode",
    "require_email_verification",
    "require_phone_verification",
    "discovery_code",
    "mobile_welcome_message",
    "public_description",
    "cover_image_url",
    "public_contact_email",
    "public_phone",
    "website_url",
    "social_links_json",
    "public_content_mode",
    "created_at",
    "updated_at",
  ],
  church_invitations: [
    "id",
    "church_id",
    "branch_id",
    "invitation_token_hash",
    "invitation_type",
    "max_uses",
    "usage_count",
    "expires_at",
    "revoked_at",
    "created_by",
    "created_at",
    "last_used_at",
  ],
  membership_applications: [
    "id",
    "user_id",
    "church_id",
    "requested_branch_id",
    "member_id",
    "application_reference",
    "application_type",
    "status",
    "submitted_information_json",
    "reviewed_by",
    "reviewed_at",
    "member_visible_message",
    "internal_review_notes",
    "created_at",
    "updated_at",
  ],
  mobile_church_relationships: [
    "id",
    "user_id",
    "church_id",
    "branch_id",
    "relationship_type",
    "status",
    "is_primary",
    "source",
    "notes",
    "created_at",
    "updated_at",
  ],
  membership_activation_challenges: [
    "id",
    "user_id",
    "church_id",
    "branch_id",
    "member_id",
    "challenge_type",
    "contact_hint",
    "code_hash",
    "attempts",
    "expires_at",
    "consumed_at",
    "created_at",
  ],
  church_members: [
    "id",
    "church_id",
    "branch_id",
    "membership_number",
    "first_name",
    "last_name",
    "other_names",
    "gender",
    "date_of_birth",
    "phone",
    "email",
    "address",
    "household_name",
    "emergency_contact_name",
    "emergency_contact_phone",
    "status",
    "join_date",
    "notes",
    "created_by",
    "created_at",
    "updated_at",
  ],
  member_families: [
    "id",
    "church_id",
    "branch_id",
    "reference_code",
    "name",
    "primary_contact_member_id",
    "contact_phone",
    "contact_email",
    "country",
    "region",
    "city",
    "address",
    "declared_adults",
    "declared_children",
    "declared_dependants",
    "status",
    "archived_at",
    "notes",
    "created_by",
    "created_at",
    "updated_at",
  ],
  member_family_members: [
    "id",
    "family_id",
    "member_id",
    "relationship",
    "is_head",
    "joined_at",
  ],
  church_groups: [
    "id",
    "church_id",
    "branch_id",
    "name",
    "group_type",
    "description",
    "leader_member_id",
    "status",
    "created_by",
    "created_at",
    "updated_at",
  ],
  church_group_members: [
    "id",
    "group_id",
    "member_id",
    "member_role",
    "status",
    "joined_at",
  ],
  church_events: [
    "id",
    "church_id",
    "branch_id",
    "title",
    "description",
    "event_type",
    "starts_at",
    "ends_at",
    "location",
    "status",
    "registration_enabled",
    "registration_capacity",
    "waitlist_enabled",
    "registration_deadline",
    "created_by",
    "created_at",
    "updated_at",
  ],
  event_program_items: [
    "id",
    "event_id",
    "sequence_no",
    "title",
    "item_type",
    "leader_member_id",
    "duration_minutes",
    "notes",
    "status",
    "created_by",
    "created_at",
    "updated_at",
  ],
  event_volunteer_assignments: [
    "id",
    "event_id",
    "member_id",
    "role_title",
    "status",
    "notes",
    "created_by",
    "created_at",
    "updated_at",
  ],
  event_registrations: [
    "id",
    "event_id",
    "church_id",
    "branch_id",
    "member_id",
    "guest_name",
    "guest_email",
    "guest_phone",
    "registration_code",
    "status",
    "checked_in_at",
    "notes",
    "created_by",
    "created_at",
    "updated_at",
  ],
  giving_categories: [
    "id",
    "church_id",
    "name",
    "description",
    "is_active",
    "created_at",
  ],
  giving_records: [
    "id",
    "church_id",
    "branch_id",
    "member_id",
    "category_id",
    "amount_minor",
    "currency",
    "giving_method",
    "giving_date",
    "reference",
    "notes",
    "status",
    "recorded_by",
    "created_at",
  ],
  finance_accounts: [
    "id",
    "church_id",
    "branch_id",
    "name",
    "account_type",
    "status",
    "created_by",
    "created_at",
  ],
  finance_transactions: [
    "id",
    "church_id",
    "branch_id",
    "account_id",
    "giving_id",
    "transaction_type",
    "category",
    "amount_minor",
    "currency",
    "transaction_date",
    "description",
    "reference",
    "status",
    "recorded_by",
    "created_at",
  ],
  finance_budgets: [
    "id",
    "church_id",
    "branch_id",
    "name",
    "period_start",
    "period_end",
    "amount_minor",
    "currency",
    "status",
    "notes",
    "created_by",
    "created_at",
    "updated_at",
  ],
  member_requests: [
    "id",
    "church_id",
    "branch_id",
    "member_id",
    "requester_user_id",
    "request_type",
    "subject",
    "details",
    "priority",
    "status",
    "assigned_to",
    "resolution_notes",
    "resolved_at",
    "created_at",
    "updated_at",
  ],
  member_request_messages: [
    "id",
    "request_id",
    "sender_user_id",
    "message",
    "visibility",
    "created_at",
  ],
  notifications: [
    "id",
    "church_id",
    "branch_id",
    "recipient_user_id",
    "notification_type",
    "title",
    "body",
    "link_url",
    "read_at",
    "created_at",
  ],
  mobile_auth_tokens: [
    "id",
    "user_id",
    "email",
    "token_hash",
    "purpose",
    "metadata_json",
    "expires_at",
    "consumed_at",
    "created_at",
  ],
  member_account_deletion_requests: [
    "id",
    "user_id",
    "reason",
    "status",
    "reviewed_by",
    "reviewed_at",
    "created_at",
    "updated_at",
  ],
  church_facilities: [
    "id",
    "church_id",
    "branch_id",
    "name",
    "facility_type",
    "address",
    "capacity",
    "status",
    "notes",
    "created_by",
    "created_at",
    "updated_at",
  ],
  church_assets: [
    "id",
    "church_id",
    "branch_id",
    "facility_id",
    "asset_tag",
    "name",
    "asset_category",
    "serial_number",
    "condition_status",
    "status",
    "purchase_date",
    "purchase_cost_minor",
    "notes",
    "created_by",
    "created_at",
    "updated_at",
  ],
  asset_maintenance: [
    "id",
    "asset_id",
    "maintenance_date",
    "description",
    "cost_minor",
    "status",
    "next_due",
    "recorded_by",
    "created_at",
  ],
  attendance_sessions: [
    "id",
    "church_id",
    "branch_id",
    "event_id",
    "session_date",
    "service_name",
    "notes",
    "created_by",
    "created_at",
  ],
  attendance_entries: [
    "id",
    "session_id",
    "member_id",
    "visitor_name",
    "visitor_phone",
    "visitor_email",
    "attendance_status",
    "first_visit",
    "follow_up_status",
    "follow_up_notes",
    "followed_up_at",
    "created_by",
    "created_at",
  ],
  discipleship_tracks: [
    "id",
    "church_id",
    "branch_id",
    "name",
    "category",
    "description",
    "duration_weeks",
    "status",
    "created_by",
    "created_at",
    "updated_at",
  ],
  discipleship_enrollments: [
    "id",
    "track_id",
    "member_id",
    "mentor_member_id",
    "status",
    "started_on",
    "completed_on",
    "notes",
    "created_by",
    "created_at",
    "updated_at",
  ],
  pastoral_care_cases: [
    "id",
    "church_id",
    "branch_id",
    "member_id",
    "assigned_to",
    "case_type",
    "priority",
    "status",
    "summary",
    "private_notes",
    "next_action",
    "next_follow_up",
    "opened_by",
    "resolved_at",
    "created_at",
    "updated_at",
  ],
  church_announcements: [
    "id",
    "church_id",
    "branch_id",
    "title",
    "body",
    "status",
    "publish_at",
    "expires_at",
    "created_by",
    "created_at",
    "updated_at",
  ],
  password_reset_tokens: [
    "id",
    "user_id",
    "token_hash",
    "expires_at",
    "consumed_at",
    "created_at",
  ],
  permissions: ["id", "code", "description"],
  role_permissions: ["role_name", "permission_id"],
  user_permissions: ["user_id", "permission_id", "effect", "created_at"],
  access_roles: [
    "name",
    "display_name",
    "description",
    "scope_type",
    "is_system",
    "is_active",
    "created_by",
    "created_at",
    "updated_at",
  ],
  access_assignments: [
    "id",
    "user_id",
    "role_name",
    "scope_type",
    "org_id",
    "church_id",
    "branch_id",
    "status",
    "starts_at",
    "ends_at",
    "created_by",
    "created_at",
    "revoked_at",
  ],
  access_invitations: [
    "id",
    "email",
    "full_name",
    "phone",
    "token_hash",
    "role_name",
    "scope_type",
    "org_id",
    "church_id",
    "branch_id",
    "invited_by",
    "expires_at",
    "accepted_at",
    "revoked_at",
    "created_at",
  ],
  subscription_plans: [
    "id",
    "code",
    "name",
    "description",
    "price_minor",
    "currency",
    "billing_interval",
    "limits_json",
    "is_active",
    "created_at",
  ],
  church_subscriptions: [
    "id",
    "church_id",
    "plan_id",
    "status",
    "provider",
    "provider_customer_id",
    "provider_subscription_id",
    "current_period_start",
    "current_period_end",
    "created_at",
    "updated_at",
  ],
  subscription_events: [
    "id",
    "church_id",
    "provider",
    "event_type",
    "provider_event_id",
    "payload_json",
    "processed_at",
    "created_at",
  ],
  church_usage_counters: [
    "id",
    "church_id",
    "metric_key",
    "period_start",
    "period_end",
    "used_value",
    "updated_at",
  ],
  activity_logs: [
    "id",
    "church_id",
    "actor_id",
    "action",
    "entity_type",
    "entity_id",
    "metadata_json",
    "created_at",
  ],
  platform_settings: [
    "id",
    "subscription_enforcement_enabled",
    "updated_by",
    "updated_at",
  ],
  platform_activity_logs: [
    "id",
    "actor_id",
    "action",
    "entity_type",
    "entity_id",
    "metadata_json",
    "created_at",
  ],
};

const PUBLIC_READ_TABLES = new Set([
  "churches",
  "live_sessions",
  "church_announcements",
  "church_events",
  "sermons",
]);
const ADMIN_ROLES = new Set(["super_admin", "org_admin", "church_admin"]);
const VALID_ROLES = new Set([
  "super_admin",
  "org_admin",
  "church_admin",
  "branch_admin",
  "operator",
  "pastor",
  "sermon_editor",
  "finance_admin",
  "event_manager",
  "media_manager",
  "church_member",
]);
const ONBOARDING_PURPOSES = new Set([
  "use_voice",
  "use_church_management",
  "register_church",
  "register_organisation",
  "join_existing_church",
]);
const ONBOARDING_STATUSES = new Set([
  "not_started",
  "in_progress",
  "pending_verification",
  "pending_approval",
  "completed",
  "skipped",
  "rejected",
]);
const BILLING_CURRENCIES = [
  ["AED", "United Arab Emirates dirham"],
  ["AUD", "Australian dollar"],
  ["BRL", "Brazilian real"],
  ["CAD", "Canadian dollar"],
  ["CHF", "Swiss franc"],
  ["CZK", "Czech koruna"],
  ["DKK", "Danish krone"],
  ["EUR", "Euro"],
  ["GBP", "British pound"],
  ["GHS", "Ghanaian cedi"],
  ["HKD", "Hong Kong dollar"],
  ["HUF", "Hungarian forint"],
  ["IDR", "Indonesian rupiah"],
  ["INR", "Indian rupee"],
  ["JPY", "Japanese yen"],
  ["KES", "Kenyan shilling"],
  ["MXN", "Mexican peso"],
  ["MYR", "Malaysian ringgit"],
  ["NGN", "Nigerian naira"],
  ["NOK", "Norwegian krone"],
  ["NZD", "New Zealand dollar"],
  ["PHP", "Philippine peso"],
  ["PLN", "Polish zloty"],
  ["SEK", "Swedish krona"],
  ["SGD", "Singapore dollar"],
  ["THB", "Thai baht"],
  ["TRY", "Turkish lira"],
  ["TWD", "New Taiwan dollar"],
  ["USD", "United States dollar"],
  ["ZAR", "South African rand"],
];
const BILLING_CURRENCY_CODES = new Set(
  BILLING_CURRENCIES.map(([code]) => code),
);

function billingCurrency(value, fallback = "NGN") {
  if (value === undefined || value === null || value === "") return fallback;
  const code = String(value).trim().toUpperCase();
  if (!BILLING_CURRENCY_CODES.has(code))
    throw Object.assign(new Error(`Unsupported billing currency: ${code}`), {
      status: 400,
      code: "VALIDATION_ERROR",
    });
  return code;
}

function authRateIdentifier(action, identity, req) {
  return createHash("sha256")
    .update(`${action}|${String(identity || "").trim().toLowerCase()}|${req.ip || "unknown"}`)
    .digest("hex");
}

async function enforceAuthRateLimit(action, identity, req, options = {}) {
  const maxAttempts = Number(options.maxAttempts || 5);
  const windowSeconds = Number(options.windowSeconds || 900);
  const blockSeconds = Number(options.blockSeconds || windowSeconds);
  const cooldownSeconds = Number(options.cooldownSeconds || 0);
  const identifierHash = authRateIdentifier(action, identity, req);
  const [rows] = await db().execute(
    "SELECT * FROM auth_rate_limits WHERE action = ? AND identifier_hash = ? LIMIT 1",
    [action, identifierHash],
  );
  const row = rows[0];
  const now = Date.now();
  if (row?.blocked_until && new Date(row.blocked_until).getTime() > now) {
    const error = Object.assign(new Error("Too many attempts. Please try again later."), {
      status: 429,
      code: "AUTH_RATE_LIMITED",
      retry_after_seconds: Math.max(1, Math.ceil((new Date(row.blocked_until).getTime() - now) / 1000)),
    });
    throw error;
  }
  if (row?.cooldown_until && new Date(row.cooldown_until).getTime() > now) {
    const error = Object.assign(new Error("Please wait before trying again."), {
      status: 429,
      code: "AUTH_COOLDOWN",
      retry_after_seconds: Math.max(1, Math.ceil((new Date(row.cooldown_until).getTime() - now) / 1000)),
    });
    throw error;
  }
  const windowExpired = !row || now - new Date(row.window_started_at).getTime() >= windowSeconds * 1000;
  const attempts = windowExpired ? 1 : Number(row.attempts || 0) + 1;
  if (!windowExpired && attempts > maxAttempts) {
    const blockedUntil = new Date(now + blockSeconds * 1000);
    await db().execute(
      "UPDATE auth_rate_limits SET attempts = ?, blocked_until = ?, cooldown_until = NULL, updated_at = NOW() WHERE id = ?",
      [attempts, blockedUntil, row.id],
    );
    const error = Object.assign(new Error("Too many attempts. Please try again later."), {
      status: 429,
      code: "AUTH_RATE_LIMITED",
      retry_after_seconds: blockSeconds,
    });
    throw error;
  }
  const windowStartedAt = windowExpired ? new Date(now) : row.window_started_at;
  const cooldownUntil = cooldownSeconds ? new Date(now + cooldownSeconds * 1000) : null;
  if (!row) {
    await db().execute(
      "INSERT INTO auth_rate_limits (id, action, identifier_hash, attempts, window_started_at, cooldown_until) VALUES (?, ?, ?, ?, ?, ?)",
      [newId(), action, identifierHash, attempts, windowStartedAt, cooldownUntil],
    );
  } else {
    await db().execute(
      "UPDATE auth_rate_limits SET attempts = ?, window_started_at = ?, cooldown_until = ?, blocked_until = NULL, updated_at = NOW() WHERE id = ?",
      [attempts, windowStartedAt, cooldownUntil, row.id],
    );
  }
}

async function clearAuthRateLimit(action, identity, req) {
  await db().execute(
    "DELETE FROM auth_rate_limits WHERE action = ? AND identifier_hash = ?",
    [action, authRateIdentifier(action, identity, req)],
  );
}

function normalizeDiscoveryCode(value) {
  const code = String(value || "")
    .trim()
    .toUpperCase();
  return code || null;
}

async function assertDiscoveryCodeAvailable(
  value,
  { churchId = null, branchId = null, executor = null } = {},
) {
  const code = normalizeDiscoveryCode(value);
  if (!code) return null;
  const runner = executor || db();
  const [churchRows] = await runner.execute(
    `SELECT church_id FROM church_mobile_settings
      WHERE UPPER(TRIM(discovery_code)) = ? AND church_id <> ? LIMIT 1`,
    [code, churchId || ""],
  );
  if (churchRows[0])
    throw Object.assign(
      new Error("That discovery code is already assigned to another church"),
      { status: 409, code: "DISCOVERY_CODE_CONFLICT" },
    );
  const [branchRows] = await runner.execute(
    `SELECT id FROM church_branches
      WHERE UPPER(TRIM(code)) = ? AND id <> ? LIMIT 1`,
    [code, branchId || ""],
  );
  if (branchRows[0])
    throw Object.assign(
      new Error("That discovery code is already assigned to another branch"),
      { status: 409, code: "DISCOVERY_CODE_CONFLICT" },
    );
  return code;
}

function permissionFor(table, operation, user) {
  if (!user || user.role === "super_admin") return null;
  if (
    (table === "organizations" ||
      table === "churches" ||
      table === "live_sessions") &&
    !user.org_id &&
    operation !== "select"
  )
    return null;
  if (table === "users") return "platform.manage_users";
  if (
    [
      "permissions",
      "role_permissions",
      "user_permissions",
      "access_roles",
      "access_assignments",
      "access_invitations",
    ].includes(table)
  )
    return "access.manage";
  if (table === "profiles") {
    // Profile reads are already restricted by baseScopeFor and the active
    // workspace. Tenant administrators do not need a platform-only user
    // management permission to read their own scoped directory.
    if (
      operation === "select" &&
      ["org_admin", "church_admin", "branch_admin", "operator", "pastor"].includes(user.role)
    ) return null;
    return "platform.manage_users";
  }
  if (table === "organizations") return "organizations.manage";
  if (table === "church_branches")
    return operation === "select"
      ? null
      : user.role === "branch_admin"
        ? "branches.manage"
        : "churches.manage";
  if (table === "church_memberships")
    return operation === "select"
      ? null
      : user.role === "branch_admin"
        ? "branch.members.manage"
        : "churches.manage";
  if (table === "church_members")
    return operation === "select" ? "members.view" : "members.manage";
  if (
    [
      "member_families",
      "member_family_members",
      "church_groups",
      "church_group_members",
    ].includes(table)
  )
    return operation === "select" ? "members.view" : "members.manage";
  if (table === "church_events")
    return operation === "select" ? "events.view" : "events.manage";
  if (
    table === "event_program_items" ||
    table === "event_volunteer_assignments"
  )
    return operation === "select" ? "events.view" : "events.manage";
  if (table === "event_registrations")
    return operation === "select" ? "events.view" : "events.manage";
  if (table === "giving_categories" || table === "giving_records")
    return operation === "select" ? "giving.view" : "giving.manage";
  if (
    ["finance_accounts", "finance_transactions", "finance_budgets"].includes(
      table,
    )
  )
    return operation === "select" ? "finance.view" : "finance.manage";
  if (table === "member_requests")
    return operation === "select" ? "requests.view" : "requests.manage";
  if (table === "notifications")
    return operation === "select"
      ? "notifications.view"
      : "notifications.manage";
  if (
    ["church_facilities", "church_assets", "asset_maintenance"].includes(table)
  )
    return operation === "select" ? "operations.view" : "operations.manage";
  if (
    [
      "sermon_media",
      "sermon_transcripts",
      "sermon_processing_jobs",
      "sermon_ai_outputs",
    ].includes(table)
  )
    return operation === "select" ? "archive.view" : "sermons.manage";
  if (table === "activity_logs")
    return operation === "select" ? "audit.view" : "audit.manage";
  if (table === "attendance_sessions" || table === "attendance_entries")
    return operation === "select" ? "attendance.view" : "attendance.manage";
  if (table === "discipleship_tracks" || table === "discipleship_enrollments")
    return operation === "select" ? "discipleship.view" : "discipleship.manage";
  if (table === "pastoral_care_cases")
    return operation === "select" ? "care.view" : "care.manage";
  if (table === "church_announcements")
    return operation === "select"
      ? "announcements.view"
      : "announcements.manage";
  if (table === "churches")
    return operation === "select" ? null : "churches.manage";
  if (["live_sessions"].includes(table)) return "bible.operator";
  if (["sermons", "sermon_verses"].includes(table))
    return operation === "select" ? "archive.view" : "sermons.manage";
  if (
    [
      "subscription_plans",
      "church_subscriptions",
      "subscription_events",
      "church_usage_counters",
    ].includes(table)
  )
    return "subscriptions.manage";
  if (table === "platform_settings" || table === "platform_activity_logs")
    return "platform.settings";
  return null;
}

async function hasPermission(user, code) {
  if (!code || user.role === "super_admin") return true;
  const [rows] = await db().execute(
    `SELECT CASE
       WHEN EXISTS (
         SELECT 1 FROM user_permissions up
         JOIN permissions p ON p.id = up.permission_id
        WHERE up.user_id = ? AND p.code = ? AND up.effect = 'deny'
       ) THEN 0
       WHEN EXISTS (
         SELECT 1 FROM user_permissions up
         JOIN permissions p ON p.id = up.permission_id
        WHERE up.user_id = ? AND p.code = ? AND up.effect = 'allow'
       ) THEN 1
       WHEN EXISTS (
         SELECT 1 FROM role_permissions rp
         JOIN permissions p ON p.id = rp.permission_id
        WHERE rp.role_name = ? AND p.code = ?
       ) THEN 1
       ELSE 0 END AS allowed`,
    [user.id, code, user.id, code, user.role, code],
  );
  return Boolean(rows[0]?.allowed);
}

async function assertWorkspaceEntity(
  user,
  { churchId = null, branchId = null } = {},
  mode = "read",
) {
  const workspace = user?.active_workspace;
  if (!workspace || workspace.type === "platform") return true;
  if (mode !== "read" && user.workspace_read_only)
    throw Object.assign(
      new Error(
        "The selected tenant workspace is read-only for platform support",
      ),
      { status: 403, code: "WORKSPACE_READ_ONLY" },
    );
  if (workspace.type === "organisation" && churchId) {
    const [rows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [churchId, workspace.organisation_id],
    );
    if (!rows[0])
      throw Object.assign(
        new Error("The record is outside the active organisation workspace"),
        { status: 403, code: "WORKSPACE_SCOPE_VIOLATION" },
      );
  }
  if (
    workspace.type === "church" &&
    churchId &&
    churchId !== workspace.church_id
  )
    throw Object.assign(
      new Error("The record is outside the active church workspace"),
      { status: 403, code: "WORKSPACE_SCOPE_VIOLATION" },
    );
  if (
    workspace.type === "branch" &&
    ((churchId && churchId !== workspace.church_id) ||
      branchId !== workspace.branch_id)
  )
    throw Object.assign(
      new Error("The record is outside the active branch workspace"),
      { status: 403, code: "WORKSPACE_SCOPE_VIOLATION" },
    );
  return true;
}

async function canManageChurch(
  user,
  churchId,
  permission = "churches.manage",
  mode = "write",
) {
  if (!user || !(await hasPermission(user, permission))) return false;
  try {
    await assertWorkspaceEntity(user, { churchId }, mode);
  } catch {
    return false;
  }
  if (user.role === "super_admin") return true;
  const [rows] = await db().execute(
    "SELECT id, org_id FROM churches WHERE id = ? LIMIT 1",
    [churchId],
  );
  const church = rows[0];
  if (!church) return false;
  if (user.role === "org_admin") return church.org_id === user.org_id;
  return church.id === user.church_id;
}

function jsonValue(value) {
  if (value === undefined || value === null) return value;
  if (typeof value !== "object") return value;
  return JSON.stringify(value);
}

async function writeAuditLog(
  req,
  { action, entityType, entityId = null, churchId = null, metadata = {} },
) {
  if (
    !req.user ||
    ["activity_logs", "platform_activity_logs"].includes(entityType)
  )
    return;
  try {
    await db().execute(
      `INSERT INTO activity_logs
        (id, church_id, actor_id, action, entity_type, entity_id, metadata_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        newId(),
        churchId || req.user.church_id || null,
        req.user.id,
        action,
        entityType,
        entityId,
        JSON.stringify(metadata || {}),
      ],
    );
  } catch (error) {
    // A logging failure must not turn a successful church operation into a
    // failed request. The error is still visible to the server operator.
    console.warn("Unable to write audit log:", error.message);
  }
}

async function writePlatformAudit(
  req,
  { action, entityType, entityId = null, metadata = {} },
) {
  if (!req.user) return;
  try {
    await db().execute(
      `INSERT INTO platform_activity_logs
        (id, actor_id, action, entity_type, entity_id, metadata_json)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        newId(),
        req.user.id,
        action,
        entityType,
        entityId,
        JSON.stringify(metadata || {}),
      ],
    );
  } catch (error) {
    console.warn("Unable to write platform audit log:", error.message);
  }
}

async function effectivePermissionCodes(user) {
  if (!user) return [];
  if (user.role === "super_admin") return ["*"];
  const [rows] = await db().execute(
    `SELECT DISTINCT p.code
       FROM permissions p
       JOIN role_permissions rp ON rp.permission_id = p.id
      WHERE rp.role_name = ?
      UNION
     SELECT DISTINCT p.code
       FROM permissions p
       JOIN user_permissions up ON up.permission_id = p.id
      WHERE up.user_id = ? AND up.effect = 'allow'
      ORDER BY code`,
    [user.role, user.id],
  );
  const [denied] = await db().execute(
    `SELECT p.code FROM permissions p
       JOIN user_permissions up ON up.permission_id = p.id
      WHERE up.user_id = ? AND up.effect = 'deny'`,
    [user.id],
  );
  const deniedCodes = new Set(denied.map((row) => row.code));
  return rows.map((row) => row.code).filter((code) => !deniedCodes.has(code));
}

function workspaceId(
  type,
  organisationId = null,
  churchId = null,
  branchId = null,
) {
  if (type === "platform") return "platform";
  if (type === "organisation") return `organisation:${organisationId}`;
  if (type === "church") return `church:${churchId}`;
  return `branch:${branchId}`;
}

async function adminWorkspacesFor(user) {
  const permissionCodes = await effectivePermissionCodes(user);
  const workspaces = [];
  if (user.role === "super_admin") {
    workspaces.push({
      id: "platform",
      type: "platform",
      name: "Shema Platform",
      read_only: false,
      support_access: false,
    });
  }

  const [personalWorkspaces] = await db().execute(
    `SELECT id, name, status FROM personal_workspaces
      WHERE user_id = ? AND status = 'active' ORDER BY created_at ASC`,
    [user.id],
  );
  for (const workspace of personalWorkspaces) {
    workspaces.push({
      id: `personal_voice:${workspace.id}`,
      type: "personal_voice",
      name: workspace.name,
      personal_workspace_id: workspace.id,
      status: workspace.status,
      read_only: false,
      support_access: false,
    });
  }

  const organisationParams = [];
  let organisationWhere = "1 = 0";
  if (user.role === "super_admin") organisationWhere = "1 = 1";
  else if (user.org_id && user.role === "org_admin") {
    organisationWhere = "o.id = ?";
    organisationParams.push(user.org_id);
  }
  const [organisations] = await db().execute(
    `SELECT o.id, o.name, o.slug, o.platform_status
       FROM organizations o WHERE ${organisationWhere}
      ORDER BY o.name ASC`,
    organisationParams,
  );
  for (const organisation of organisations) {
    workspaces.push({
      id: workspaceId("organisation", organisation.id),
      type: "organisation",
      name: organisation.name,
      organisation_id: organisation.id,
      status: organisation.platform_status,
      read_only: user.role === "super_admin",
      support_access: false,
    });
  }

  const churchParams = [];
  let churchWhere = "1 = 0";
  if (user.role === "super_admin") churchWhere = "1 = 1";
  else if (user.role === "org_admin" && user.org_id) {
    churchWhere = "c.org_id = ?";
    churchParams.push(user.org_id);
  } else if (user.church_id) {
    churchWhere = "c.id = ?";
    churchParams.push(user.church_id);
  }
  const [churches] = await db().execute(
    `SELECT c.id, c.org_id, c.name, c.slug, c.logo_url, c.platform_status,
            o.name AS organisation_name
       FROM churches c JOIN organizations o ON o.id = c.org_id
      WHERE ${churchWhere}
      ORDER BY c.name ASC`,
    churchParams,
  );
  for (const church of churches) {
    workspaces.push({
      id: workspaceId("church", church.org_id, church.id),
      type: "church",
      name: church.name,
      organisation_id: church.org_id,
      organisation_name: church.organisation_name,
      church_id: church.id,
      logo_url: church.logo_url,
      status: church.platform_status,
      read_only: user.role === "super_admin",
      support_access: false,
    });
  }

  const branchParams = [];
  let branchWhere = "1 = 0";
  if (user.role === "super_admin") branchWhere = "1 = 1";
  else if (user.role === "org_admin" && user.org_id) {
    branchWhere = "c.org_id = ?";
    branchParams.push(user.org_id);
  } else if (user.role === "church_admin" && user.church_id) {
    branchWhere = "b.church_id = ?";
    branchParams.push(user.church_id);
  } else if (user.branch_ids?.length) {
    branchWhere = `b.id IN (${user.branch_ids.map(() => "?").join(", ")})`;
    branchParams.push(...user.branch_ids);
  }
  const [branches] = await db().execute(
    `SELECT b.id, b.church_id, b.name, b.address, b.is_active,
            c.org_id, c.name AS church_name, o.name AS organisation_name
       FROM church_branches b
       JOIN churches c ON c.id = b.church_id
       JOIN organizations o ON o.id = c.org_id
      WHERE ${branchWhere}
      ORDER BY o.name ASC, c.name ASC, b.name ASC`,
    branchParams,
  );
  for (const branch of branches) {
    workspaces.push({
      id: workspaceId("branch", branch.org_id, branch.church_id, branch.id),
      type: "branch",
      name: branch.name,
      organisation_id: branch.org_id,
      organisation_name: branch.organisation_name,
      church_id: branch.church_id,
      church_name: branch.church_name,
      branch_id: branch.id,
      address: branch.address,
      status: branch.is_active ? "active" : "inactive",
      read_only: user.role === "super_admin",
      support_access: false,
    });
  }
  return { workspaces, permissionCodes };
}

async function requestedWorkspace(user, body = {}) {
  const { workspaces, permissionCodes } = await adminWorkspacesFor(user);
  const requestedId = String(body.workspace_id || "").trim();
  let selected =
    workspaces.find((item) => item.id === requestedId) ||
    (requestedId.startsWith("support:")
      ? await resolveSupportWorkspace(user, requestedId)
      : null);
  if (!selected)
    throw Object.assign(
      new Error("That workspace is not available to this account"),
      { status: 403, code: "WORKSPACE_NOT_AUTHORIZED" },
    );
  if (user.role === "branch_admin" && selected.type === "church") {
    selected = workspaces.find((item) => item.type === "branch" && item.church_id === selected.church_id);
    if (!selected) throw Object.assign(new Error("No authorised branch is available for this church"), { status: 403, code: "BRANCH_SCOPE_REQUIRED" });
  }
  const active = {
    ...selected,
    permission_codes: permissionCodes,
    entitlements: selected.church_id
      ? await mobileEntitlement(selected.church_id)
      : { allowed: true, state: "platform" },
    read_only:
      selected.access_mode === "elevated"
        ? false
        : selected.type === "platform"
          ? false
          : selected.read_only !== false && user.role === "super_admin",
  };
  return { active, workspaces, permissionCodes };
}

async function resolveSupportWorkspace(user, workspaceId) {
  const sessionId = String(workspaceId || "").replace(/^support:/, "");
  const [rows] = await db().execute(
    `SELECT s.id, s.organisation_id, s.church_id, s.branch_id, s.reason, s.expires_at,
            c.name AS church_name, c.logo_url, c.platform_status,
            o.name AS organisation_name, b.name AS branch_name
       FROM workspace_support_sessions s
       JOIN churches c ON c.id = s.church_id
       JOIN organizations o ON o.id = s.organisation_id
       LEFT JOIN church_branches b ON b.id = s.branch_id
      WHERE s.id = ? AND s.actor_id = ? AND s.ended_at IS NULL AND s.expires_at > NOW()
      LIMIT 1`,
    [sessionId, user.id],
  );
  const support = rows[0];
  if (!support)
    throw Object.assign(
      new Error("This support session has expired or is no longer available"),
      { status: 403, code: "SUPPORT_SESSION_EXPIRED" },
    );
  return {
    id: `support:${support.id}`,
    type: support.branch_id ? "branch" : "church",
    name: support.branch_id ? support.branch_name : support.church_name,
    church_name: support.church_name,
    organisation_name: support.organisation_name,
    organisation_id: support.organisation_id,
    church_id: support.church_id,
    branch_id: support.branch_id,
    logo_url: support.logo_url,
    status: support.platform_status,
    read_only: false,
    support_access: true,
    access_mode: "elevated",
    support_session_id: support.id,
    support_reason: support.reason,
    session_expires_at: support.expires_at,
  };
}

function defaultWorkspaceId(user, workspaces) {
  const lastWorkspace = workspaces.find((item) => item.id === user.last_workspace_id);
  if (lastWorkspace && !(user.role === "branch_admin" && lastWorkspace.type === "church"))
    return lastWorkspace.id;
  if (user.role === "super_admin") return "platform";
  if (user.org_id && user.role === "org_admin")
    return workspaces.find((item) => item.type === "organisation")?.id || null;
  if (user.role === "branch_admin")
    return workspaces.find((item) => item.type === "branch")?.id || null;
  if (user.role === "church_admin" || user.church_id)
    return workspaces.find((item) => item.type === "church")?.id || null;
  return workspaces.find((item) => item.type === "personal_voice")?.id || null;
}

app.get("/api/admin/workspaces", requireAuth, async (req, res) => {
  try {
    if (req.user.role === "church_member")
      return res
        .status(403)
        .json({
          error: "Administrative workspace access required",
          code: "WORKSPACE_NOT_AUTHORIZED",
        });
    const result = await adminWorkspacesFor(req.user);
    res.json({
      success: true,
      data: {
        workspaces: result.workspaces,
        permission_codes: result.permissionCodes,
      },
      error: null,
    });
  } catch (error) {
    res
      .status(error.status || 400)
      .json({ error: error.message, code: error.code });
  }
});

app.get("/api/admin/workspaces/current", requireAuth, async (req, res) => {
  try {
    if (req.user.role === "church_member")
      return res
        .status(403)
        .json({
          error: "Administrative workspace access required",
          code: "WORKSPACE_NOT_AUTHORIZED",
        });
    const { workspaces, permissionCodes } = await adminWorkspacesFor(req.user);
    const requestedId = String(req.query.workspace_id || "").trim();
    // Honour a valid workspace selected by the user. The selected workspace
    // is persisted below, so a refresh restores the same context rather than
    // silently overriding an intentional Voice or tenant selection with an
    // older last_workspace_id value.
    const activeId = requestedId || defaultWorkspaceId(req.user, workspaces);
    const selected =
      workspaces.find((item) => item.id === activeId) ||
      (activeId.startsWith("support:")
        ? await resolveSupportWorkspace(req.user, activeId)
        : null);
    if (!selected)
      return res
        .status(409)
        .json({
          error: "No valid administrative workspace is available",
          code: "WORKSPACE_NOT_AUTHORIZED",
        });
    await db().execute(
      "UPDATE profiles SET last_workspace_id = ? WHERE id = ?",
      [selected.id, req.user.id],
    );
    const active = {
      ...selected,
      permission_codes: permissionCodes,
      entitlements: selected.church_id
        ? await mobileEntitlement(selected.church_id)
        : { allowed: true, state: "platform" },
      read_only:
        selected.access_mode === "elevated"
          ? false
          : selected.type !== "platform" && req.user.role === "super_admin",
      support_access: selected.access_mode === "elevated",
    };
    res.json({
      success: true,
      data: { active, workspaces, permission_codes: permissionCodes },
      error: null,
    });
  } catch (error) {
    res
      .status(error.status || 400)
      .json({ error: error.message, code: error.code });
  }
});

app.post("/api/admin/workspaces/switch", requireAuth, async (req, res) => {
  try {
    if (req.user.role === "church_member")
      return res
        .status(403)
        .json({
          error: "Administrative workspace access required",
          code: "WORKSPACE_NOT_AUTHORIZED",
        });
    const result = await requestedWorkspace(req.user, req.body);
    const target = result.active;
    await db().execute(
      "UPDATE profiles SET last_workspace_id = ? WHERE id = ?",
      [target.id, req.user.id],
    );
    if (target.type === "platform")
      await writePlatformAudit(req, {
        action: "workspace.entered",
        entityType: "platform",
        metadata: { workspace_id: target.id },
      });
    else
      await writePlatformAudit(req, {
        action: "workspace.entered",
        entityType: target.type,
        entityId:
          target.church_id || target.organisation_id || target.branch_id,
        metadata: { workspace_id: target.id, read_only: target.read_only },
      });
    res.json({ success: true, data: result, error: null });
  } catch (error) {
    res
      .status(error.status || 400)
      .json({ error: error.message, code: error.code });
  }
});

app.post(
  "/api/admin/workspaces/support/start",
  requireAuth,
  async (req, res) => {
    try {
      if (
        req.user.role !== "super_admin" ||
        req.user.active_workspace?.type !== "platform"
      )
        throw Object.assign(
          new Error("Start elevated support from the platform workspace"),
          { status: 403, code: "PLATFORM_WORKSPACE_REQUIRED" },
        );
      if (!(await hasPermission(req.user, "platform.support_access")))
        throw Object.assign(
          new Error("Permission required: platform.support_access"),
          { status: 403, code: "ACCESS_NOT_AUTHORIZED" },
        );
      const reason = String(req.body?.reason || "").trim();
      if (reason.length < 10 || reason.length > 500)
        throw Object.assign(
          new Error(
            "A support reason between 10 and 500 characters is required",
          ),
          { status: 400, code: "VALIDATION_ERROR" },
        );
      const duration = Math.min(
        120,
        Math.max(
          15,
          Number.parseInt(req.body?.duration_minutes || "30", 10) || 30,
        ),
      );
      const churchId = String(req.body?.church_id || "").trim();
      const branchId = String(req.body?.branch_id || "").trim() || null;
      const [churchRows] = await db().execute(
        "SELECT id, org_id FROM churches WHERE id = ? LIMIT 1",
        [churchId],
      );
      if (!churchRows[0])
        throw Object.assign(new Error("Church not found"), {
          status: 404,
          code: "RESOURCE_NOT_FOUND",
        });
      if (branchId) {
        const [branchRows] = await db().execute(
          "SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
          [branchId, churchId],
        );
        if (!branchRows[0])
          throw Object.assign(
            new Error("The selected branch does not belong to this church"),
            { status: 400, code: "VALIDATION_ERROR" },
          );
      }
      const sessionId = newId();
      await db().execute(
        `INSERT INTO workspace_support_sessions (id, actor_id, organisation_id, church_id, branch_id, reason, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
        [
          sessionId,
          req.user.id,
          churchRows[0].org_id,
          churchId,
          branchId,
          reason,
          duration,
        ],
      );
      const active = await resolveSupportWorkspace(
        req.user,
        `support:${sessionId}`,
      );
      const { workspaces, permissionCodes } = await adminWorkspacesFor(
        req.user,
      );
      await writePlatformAudit(req, {
        action: "workspace.support_started",
        entityType: "church",
        entityId: churchId,
        metadata: {
          support_session_id: sessionId,
          branch_id: branchId,
          reason,
          duration_minutes: duration,
        },
      });
      res.json({
        success: true,
        data: {
          active: {
            ...active,
            permission_codes: permissionCodes,
            entitlements: await mobileEntitlement(churchId),
          },
          workspaces,
          permission_codes: permissionCodes,
        },
        error: null,
      });
    } catch (error) {
      res
        .status(error.status || 400)
        .json({
          success: false,
          error: error.message,
          code: error.code || "SUPPORT_SESSION_FAILED",
        });
    }
  },
);

app.post("/api/admin/workspaces/support/end", requireAuth, async (req, res) => {
  try {
    const sessionId = String(
      req.body?.support_session_id ||
        req.user.active_workspace?.support_session_id ||
        "",
    ).trim();
    if (sessionId)
      await db().execute(
        "UPDATE workspace_support_sessions SET ended_at = NOW() WHERE id = ? AND actor_id = ? AND ended_at IS NULL",
        [sessionId, req.user.id],
      );
    if (req.user.role === "super_admin")
      await writePlatformAudit(req, {
        action: "workspace.support_ended",
        entityType: "church",
        entityId: req.user.active_workspace?.church_id || null,
        metadata: { support_session_id: sessionId },
      });
    const { workspaces, permissionCodes } = await adminWorkspacesFor(req.user);
    const active = workspaces.find((item) => item.id === "platform") || null;
    res.json({
      success: true,
      data: {
        active: active
          ? {
              ...active,
              permission_codes: permissionCodes,
              read_only: false,
              support_access: false,
            }
          : null,
        workspaces,
        permission_codes: permissionCodes,
      },
      error: null,
    });
  } catch (error) {
    res
      .status(error.status || 400)
      .json({
        success: false,
        error: error.message,
        code: error.code || "SUPPORT_SESSION_FAILED",
      });
  }
});

app.post("/api/admin/workspaces/exit", requireAuth, async (req, res) => {
  try {
    if (req.user.active_workspace?.support_session_id)
      await db().execute(
        "UPDATE workspace_support_sessions SET ended_at = NOW() WHERE id = ? AND actor_id = ? AND ended_at IS NULL",
        [req.user.active_workspace.support_session_id, req.user.id],
      );
    const { workspaces, permissionCodes } = await adminWorkspacesFor(req.user);
    const targetId = defaultWorkspaceId(req.user, workspaces);
    const active = workspaces.find((item) => item.id === targetId) || null;
    if (active)
      await db().execute(
        "UPDATE profiles SET last_workspace_id = ? WHERE id = ?",
        [active.id, req.user.id],
      );
    if (req.user.role === "super_admin")
      await writePlatformAudit(req, {
        action: "workspace.exited",
        entityType: "workspace",
        metadata: { previous_workspace_id: req.body?.workspace_id || null },
      });
    res.json({
      success: true,
      data: {
        active: active
          ? {
              ...active,
              permission_codes: permissionCodes,
              read_only: false,
              support_access: false,
            }
          : null,
        workspaces,
        permission_codes: permissionCodes,
      },
      error: null,
    });
  } catch (error) {
    res
      .status(error.status || 400)
      .json({ error: error.message, code: error.code });
  }
});

function workspaceDashboardScope(user) {
  const workspace = user?.active_workspace;
  if (!workspace?.church_id || !["church", "branch"].includes(workspace.type))
    throw Object.assign(new Error("A church workspace is required"), {
      status: 409,
      code: "CHURCH_WORKSPACE_REQUIRED",
    });
  return {
    workspace,
    branchId: workspace.type === "branch" ? workspace.branch_id : null,
  };
}

app.get("/api/workspace/dashboard", requireAuth, async (req, res) => {
  try {
    if (req.user.role === "church_member")
      return res
        .status(403)
        .json({
          success: false,
          error: "Administrative church workspace access required",
          code: "WORKSPACE_NOT_AUTHORIZED",
        });
    const { workspace, branchId } = workspaceDashboardScope(req.user);
    const churchId = workspace.church_id;
    const branchMember = branchId ? " AND m.branch_id = ?" : "";
    const branchMembership = branchId ? " AND cm.branch_id = ?" : "";
    const branchApplication = branchId ? " AND ma.requested_branch_id = ?" : "";
    const branchSermon = branchId ? " AND s.branch_id = ?" : "";
    const branchEvent = branchId ? " AND e.branch_id = ?" : "";
    const branchAnnouncement = branchId ? " AND a.branch_id = ?" : "";
    const branchRequest = branchId ? " AND r.branch_id = ?" : "";
    const branchAttendance = branchId ? " AND ats.branch_id = ?" : "";
    const branchParams = branchId ? [branchId] : [];
    const [churchRows] = await db().execute(
      `SELECT c.id, c.name, c.slug, c.logo_url, c.primary_color, c.bg_color, c.text_color, c.org_id AS organisation_id, o.name AS organisation_name
      FROM churches c JOIN organizations o ON o.id = c.org_id WHERE c.id = ? LIMIT 1`,
      [churchId],
    );
    if (!churchRows[0])
      return res
        .status(404)
        .json({
          success: false,
          error: "Church not found",
          code: "RESOURCE_NOT_FOUND",
        });
    const [branchRows] = await db().execute(
      "SELECT id, church_id, name, code, city, region, country, is_active FROM church_branches WHERE church_id = ? AND is_active = 1 ORDER BY name ASC",
      [churchId],
    );
    const metricQueries = [
      [
        "total_members",
        `SELECT COUNT(*) AS value FROM church_members m WHERE m.church_id = ?${branchMember}`,
        [churchId, ...branchParams],
      ],
      [
        "active_members",
        `SELECT COUNT(*) AS value FROM church_members m WHERE m.church_id = ? AND m.status = 'active'${branchMember}`,
        [churchId, ...branchParams],
      ],
      [
        "pending_members",
        `SELECT COUNT(*) AS value FROM church_members m WHERE m.church_id = ? AND m.status = 'pending'${branchMember}`,
        [churchId, ...branchParams],
      ],
      [
        "pending_applications",
        `SELECT COUNT(*) AS value FROM membership_applications ma WHERE ma.church_id = ? AND ma.status = 'pending'${branchApplication}`,
        [churchId, ...branchParams],
      ],
      [
        "active_branches",
        `SELECT COUNT(*) AS value FROM church_branches b WHERE b.church_id = ? AND b.is_active = 1${branchId ? " AND b.id = ?" : ""}`,
        [churchId, ...(branchId ? [branchId] : [])],
      ],
      [
        "administrators",
        `SELECT COUNT(*) AS value FROM profiles p WHERE p.church_id = ? AND p.role <> 'church_member'`,
        [churchId],
      ],
      [
        "attendance_30d",
        `SELECT COUNT(*) AS value FROM attendance_entries ae JOIN attendance_sessions ats ON ats.id = ae.session_id WHERE ats.church_id = ? AND ats.session_date >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)${branchAttendance}`,
        [churchId, ...branchParams],
      ],
      [
        "published_sermons",
        `SELECT COUNT(*) AS value FROM sermons s WHERE s.church_id = ? AND s.status = 'published'${branchSermon}`,
        [churchId, ...branchParams],
      ],
      [
        "sermons_awaiting_review",
        `SELECT COUNT(*) AS value FROM sermons s WHERE s.church_id = ? AND s.status = 'in_review'${branchSermon}`,
        [churchId, ...branchParams],
      ],
      [
        "upcoming_events",
        `SELECT COUNT(*) AS value FROM church_events e WHERE e.church_id = ? AND e.starts_at >= NOW() AND e.status IN ('scheduled', 'published')${branchEvent}`,
        [churchId, ...branchParams],
      ],
      [
        "mobile_accounts",
        `SELECT COUNT(*) AS value FROM church_memberships cm WHERE cm.church_id = ? AND cm.status = 'active'${branchMembership}`,
        [churchId, ...branchParams],
      ],
      [
        "announcements",
        `SELECT COUNT(*) AS value FROM church_announcements a WHERE a.church_id = ? AND a.status = 'published' AND (a.publish_at IS NULL OR a.publish_at <= NOW())${branchAnnouncement}`,
        [churchId, ...branchParams],
      ],
      [
        "pending_requests",
        `SELECT COUNT(*) AS value FROM member_requests r WHERE r.church_id = ? AND r.status IN ('new', 'pending', 'in_progress')${branchRequest}`,
        [churchId, ...branchParams],
      ],
    ];
    const metricPairs = await Promise.all(
      metricQueries.map(async ([key, sql, params]) => {
        const [rows] = await db().execute(sql, params);
        return [key, Number(rows[0]?.value || 0)];
      }),
    );
    const metrics = Object.fromEntries(metricPairs);
    const [membershipTrend] = await db().execute(
      `SELECT DATE_FORMAT(m.created_at, '%Y-%m-01') AS period, COUNT(*) AS total FROM church_members m WHERE m.church_id = ? AND m.created_at >= DATE_SUB(CURDATE(), INTERVAL 5 MONTH)${branchMember} GROUP BY period ORDER BY period`,
      [churchId, ...branchParams],
    );
    const [attendanceTrend] = await db().execute(
      `SELECT DATE_FORMAT(ats.session_date, '%Y-%m-01') AS period, COUNT(ae.id) AS total FROM attendance_sessions ats LEFT JOIN attendance_entries ae ON ae.session_id = ats.id WHERE ats.church_id = ? AND ats.session_date >= DATE_SUB(CURDATE(), INTERVAL 5 MONTH)${branchAttendance} GROUP BY period ORDER BY period`,
      [churchId, ...branchParams],
    );
    const [sermonTrend] = await db().execute(
      `SELECT DATE_FORMAT(s.sermon_date, '%Y-%m-01') AS period, COUNT(*) AS total FROM sermons s WHERE s.church_id = ? AND s.sermon_date >= DATE_SUB(CURDATE(), INTERVAL 5 MONTH)${branchSermon} GROUP BY period ORDER BY period`,
      [churchId, ...branchParams],
    );
    const [recentActivity] = await db().execute(
      `SELECT al.id, al.action, al.entity_type, al.created_at, COALESCE(p.full_name, u.email, 'System') AS actor_name FROM activity_logs al LEFT JOIN users u ON u.id = al.actor_id LEFT JOIN profiles p ON p.id = al.actor_id WHERE al.church_id = ? ORDER BY al.created_at DESC LIMIT 8`,
      [churchId],
    );
    res.json({
      success: true,
      data: {
        context: {
          actor_id: req.user.id,
          actor_role: req.user.role,
          organisation_id: churchRows[0].organisation_id,
          church_id: churchId,
          branch_id: branchId,
          access_mode:
            workspace.access_mode ||
            (req.user.workspace_read_only ? "read_only" : "standard"),
          support_session_id: workspace.support_session_id || null,
          session_expires_at: workspace.session_expires_at || null,
          church: churchRows[0],
          branches: branchRows,
          workspace,
        },
        metrics,
        trends: {
          membership: membershipTrend,
          attendance: attendanceTrend,
          sermons: sermonTrend,
        },
        recent_activity: recentActivity,
      },
      error: null,
    });
  } catch (error) {
    res
      .status(error.status || 500)
      .json({
        success: false,
        error: error.message,
        code: error.code || "WORKSPACE_DASHBOARD_FAILED",
      });
  }
});

const ACCESS_ROLE_SCOPES = {
  super_admin: "platform",
  org_admin: "organisation",
  church_admin: "church",
  branch_admin: "branch",
  operator: "church",
  pastor: "church",
  sermon_editor: "church",
  finance_admin: "church",
  event_manager: "church",
  media_manager: "church",
  church_member: "church",
};

function accessFailure(message, status = 403, code = "ACCESS_NOT_AUTHORIZED") {
  return Object.assign(new Error(message), { status, code });
}

async function requireAccessCapability(
  req,
  code = "access.view",
  mode = "read",
) {
  if (!req.user || !(await hasPermission(req.user, code)))
    throw accessFailure(`Permission required: ${code}`);
  if (mode !== "read" && req.user.workspace_read_only)
    throw accessFailure(
      "The selected tenant workspace is read-only for platform support",
      403,
      "WORKSPACE_READ_ONLY",
    );
  if (
    mode !== "read" &&
    req.user.role === "super_admin" &&
    req.user.active_workspace?.type !== "platform"
  )
    throw accessFailure(
      "Switch to the platform workspace before changing identity access",
      403,
      "PLATFORM_WORKSPACE_REQUIRED",
    );
}

function accessDirectoryScope(user, alias = "p") {
  if (user.role === "super_admin") return { sql: "1 = 1", params: [] };
  if (user.role === "org_admin" && user.org_id)
    return {
      sql: `(${alias}.org_id = ? OR EXISTS (SELECT 1 FROM access_assignments a_scope WHERE a_scope.user_id = ${alias}.id AND a_scope.org_id = ? AND a_scope.status = 'active'))`,
      params: [user.org_id, user.org_id],
    };
  if (user.role === "church_admin" && user.church_id)
    return {
      sql: `(${alias}.church_id = ? OR EXISTS (SELECT 1 FROM access_assignments a_scope WHERE a_scope.user_id = ${alias}.id AND a_scope.church_id = ? AND a_scope.status = 'active'))`,
      params: [user.church_id, user.church_id],
    };
  if (user.role === "branch_admin" && user.branch_ids?.length) {
    const placeholders = user.branch_ids.map(() => "?").join(", ");
    return {
      sql: `EXISTS (SELECT 1 FROM access_assignments a_scope WHERE a_scope.user_id = ${alias}.id AND a_scope.branch_id IN (${placeholders}) AND a_scope.status = 'active')`,
      params: user.branch_ids,
    };
  }
  return { sql: "1 = 0", params: [] };
}

async function validateAccessTarget(req, target, mode = "read") {
  const scopeType =
    String(target.scope_type || "").toLowerCase() ||
    ACCESS_ROLE_SCOPES[target.role_name] ||
    "church";
  const orgId = target.org_id || target.organisation_id || null;
  const churchId = target.church_id || null;
  const branchId = target.branch_id || null;
  if (scopeType === "platform") {
    if (req.user.role !== "super_admin")
      throw accessFailure("Only a super administrator can use platform scope");
    return {
      scope_type: scopeType,
      org_id: null,
      church_id: null,
      branch_id: null,
    };
  }
  if (scopeType === "organisation") {
    if (!orgId)
      throw accessFailure(
        "An organisation is required for this assignment",
        400,
        "VALIDATION_ERROR",
      );
    const [rows] = await db().execute(
      "SELECT id FROM organizations WHERE id = ? LIMIT 1",
      [orgId],
    );
    if (!rows[0])
      throw accessFailure("Organisation not found", 400, "VALIDATION_ERROR");
    if (req.user.role !== "super_admin" && req.user.org_id !== orgId)
      throw accessFailure("The organisation is outside your access scope");
    return {
      scope_type: scopeType,
      org_id: orgId,
      church_id: null,
      branch_id: null,
    };
  }
  if (scopeType === "church") {
    if (!churchId)
      throw accessFailure(
        "A church is required for this assignment",
        400,
        "VALIDATION_ERROR",
      );
    const [rows] = await db().execute(
      "SELECT id, org_id FROM churches WHERE id = ? LIMIT 1",
      [churchId],
    );
    if (!rows[0])
      throw accessFailure("Church not found", 400, "VALIDATION_ERROR");
    if (orgId && rows[0].org_id !== orgId)
      throw accessFailure(
        "The church does not belong to the selected organisation",
        400,
        "VALIDATION_ERROR",
      );
    if (req.user.role === "org_admin" && rows[0].org_id !== req.user.org_id)
      throw accessFailure("The church is outside your organisation");
    if (
      ["church_admin", "branch_admin"].includes(req.user.role) &&
      rows[0].id !== req.user.church_id
    )
      throw accessFailure("The church is outside your access scope");
    return {
      scope_type: scopeType,
      org_id: rows[0].org_id,
      church_id: churchId,
      branch_id: null,
    };
  }
  if (scopeType === "branch") {
    if (!branchId)
      throw accessFailure(
        "A branch is required for this assignment",
        400,
        "VALIDATION_ERROR",
      );
    const [rows] = await db().execute(
      "SELECT b.id, b.church_id, c.org_id FROM church_branches b JOIN churches c ON c.id = b.church_id WHERE b.id = ? LIMIT 1",
      [branchId],
    );
    if (!rows[0])
      throw accessFailure("Branch not found", 400, "VALIDATION_ERROR");
    if (churchId && rows[0].church_id !== churchId)
      throw accessFailure(
        "The branch does not belong to the selected church",
        400,
        "VALIDATION_ERROR",
      );
    if (orgId && rows[0].org_id !== orgId)
      throw accessFailure(
        "The branch does not belong to the selected organisation",
        400,
        "VALIDATION_ERROR",
      );
    if (req.user.role === "org_admin" && rows[0].org_id !== req.user.org_id)
      throw accessFailure("The branch is outside your organisation");
    if (
      req.user.role === "church_admin" &&
      rows[0].church_id !== req.user.church_id
    )
      throw accessFailure("The branch is outside your church");
    if (
      req.user.role === "branch_admin" &&
      !req.user.branch_ids?.includes(rows[0].id)
    )
      throw accessFailure("The branch is outside your access scope");
    return {
      scope_type: scopeType,
      org_id: rows[0].org_id,
      church_id: rows[0].church_id,
      branch_id: branchId,
    };
  }
  throw accessFailure("Unsupported access scope", 400, "VALIDATION_ERROR");
}

function canDelegateRole(actor, roleName, scopeType) {
  if (actor.role === "super_admin") return true;
  if (roleName === "super_admin" || scopeType === "platform") return false;
  if (actor.role === "org_admin")
    return (
      (["organisation", "church", "branch"].includes(scopeType) &&
        roleName !== "org_admin") ||
      (scopeType === "organisation" && roleName === "org_admin")
    );
  if (actor.role === "church_admin")
    return (
      ["church", "branch"].includes(scopeType) &&
      !["org_admin", "super_admin"].includes(roleName)
    );
  if (actor.role === "branch_admin")
    return (
      scopeType === "branch" &&
      [
        "branch_admin",
        "operator",
        "pastor",
        "event_manager",
        "media_manager",
        "sermon_editor",
      ].includes(roleName)
    );
  return false;
}

async function accessRoleName(roleName) {
  const [rows] = await db().execute(
    "SELECT name, display_name, description, scope_type, is_system, is_active FROM access_roles WHERE name = ? LIMIT 1",
    [roleName],
  );
  return rows[0] || null;
}

async function assertVisibleAdministrator(req, userId) {
  const scope = accessDirectoryScope(req.user, "p");
  const [rows] = await db().execute(
    `SELECT u.id, u.email, u.account_status, p.org_id, p.church_id, p.role FROM users u JOIN profiles p ON p.id = u.id WHERE u.id = ? AND p.role <> 'church_member' AND ${scope.sql} LIMIT 1`,
    [userId, ...scope.params],
  );
  if (!rows[0])
    throw accessFailure(
      "Administrator not found or outside your access scope",
      404,
      "RESOURCE_NOT_FOUND",
    );
  return rows[0];
}

app.get("/api/admin/access/overview", requireAuth, async (req, res) => {
  try {
    await requireAccessCapability(req, "access.view");
    const scope = accessDirectoryScope(req.user, "p");
    const base = `FROM users u JOIN profiles p ON p.id = u.id WHERE p.role <> 'church_member' AND ${scope.sql}`;
    const [counts] = await db().execute(
      `SELECT COUNT(*) total, SUM(u.account_status = 'active') active, SUM(u.account_status = 'suspended') suspended, SUM(u.account_status = 'invited') invited, SUM(p.role = 'super_admin') platform_admins, SUM(p.role = 'org_admin') organisation_admins, SUM(p.role = 'church_admin') church_admins, SUM(p.role = 'branch_admin') branch_admins ${base}`,
      scope.params,
    );
    const [roleCounts] = await db().execute(
      `SELECT SUM(is_system = 1) system_roles, SUM(is_system = 0 AND is_active = 1) custom_roles FROM access_roles`,
    );
    const [pending] = await db().execute(
      `SELECT COUNT(*) total FROM access_invitations i WHERE i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > NOW()`,
    );
    const [activity] = await db().execute(
      `SELECT id, actor_id, action, entity_type, entity_id, metadata_json, created_at FROM platform_activity_logs ORDER BY created_at DESC LIMIT 8`,
    );
    res.json({
      success: true,
      data: {
        counts: {
          total: Number(counts[0]?.total || 0),
          active: Number(counts[0]?.active || 0),
          suspended: Number(counts[0]?.suspended || 0),
          invited: Number(counts[0]?.invited || 0),
          pending_invitations: Number(pending[0]?.total || 0),
          platform_admins: Number(counts[0]?.platform_admins || 0),
          organisation_admins: Number(counts[0]?.organisation_admins || 0),
          church_admins: Number(counts[0]?.church_admins || 0),
          branch_admins: Number(counts[0]?.branch_admins || 0),
        },
        roles: {
          system: Number(roleCounts[0]?.system_roles || 0),
          custom: Number(roleCounts[0]?.custom_roles || 0),
        },
        recent_activity: activity,
      },
      error: null,
    });
  } catch (error) {
    res
      .status(error.status || 400)
      .json({ error: error.message, code: error.code });
  }
});

app.get("/api/admin/access/administrators", requireAuth, async (req, res) => {
  try {
    await requireAccessCapability(req, "access.view");
    const page = Math.max(1, Number.parseInt(req.query.page || "1", 10) || 1);
    const pageSize = Math.min(
      100,
      Math.max(1, Number.parseInt(req.query.page_size || "25", 10) || 25),
    );
    const offset = (page - 1) * pageSize;
    const q = String(req.query.q || "").trim();
    const role = String(req.query.role || "").trim();
    const status = String(req.query.status || "").trim();
    const orgId = String(req.query.org_id || "").trim();
    const churchId = String(req.query.church_id || "").trim();
    const branchId = String(req.query.branch_id || "").trim();
    const scope = accessDirectoryScope(req.user, "p");
    const where = [`p.role <> 'church_member'`, `(${scope.sql})`];
    const params = [...scope.params];
    if (q) {
      where.push("(u.email LIKE ? OR p.full_name LIKE ?)");
      params.push(`%${q}%`, `%${q}%`);
    }
    if (role) {
      where.push("p.role = ?");
      params.push(role);
    }
    if (status) {
      where.push("u.account_status = ?");
      params.push(status);
    }
    if (orgId) {
      where.push("p.org_id = ?");
      params.push(orgId);
    }
    if (churchId) {
      where.push("p.church_id = ?");
      params.push(churchId);
    }
    if (branchId) {
      where.push(
        "EXISTS (SELECT 1 FROM church_memberships cm_filter WHERE cm_filter.user_id = u.id AND cm_filter.branch_id = ? AND cm_filter.status = 'active')",
      );
      params.push(branchId);
    }
    const sortMap = {
      name: "p.full_name",
      email: "u.email",
      role: "p.role",
      status: "u.account_status",
      last_login: "u.last_login_at",
      created: "u.created_at",
    };
    const sort =
      sortMap[String(req.query.sort || "created")] || sortMap.created;
    const direction =
      String(req.query.direction || "desc").toLowerCase() === "asc"
        ? "ASC"
        : "DESC";
    const sql = `SELECT u.id, u.email, u.account_status, u.last_login_at, u.created_at, p.full_name, p.role, p.org_id, p.church_id, o.name AS organisation_name, c.name AS church_name, (SELECT GROUP_CONCAT(DISTINCT b.name ORDER BY b.name SEPARATOR ', ') FROM church_memberships cm JOIN church_branches b ON b.id = cm.branch_id WHERE cm.user_id = u.id AND cm.status = 'active') AS branch_names, (SELECT COUNT(*) FROM access_assignments aa WHERE aa.user_id = u.id AND aa.status = 'active') AS assignment_count FROM users u JOIN profiles p ON p.id = u.id LEFT JOIN organizations o ON o.id = p.org_id LEFT JOIN churches c ON c.id = p.church_id WHERE ${where.join(" AND ")} ORDER BY ${sort} ${direction} LIMIT ? OFFSET ?`;
    const [rows] = await db().execute(sql, [...params, pageSize, offset]);
    const [totalRows] = await db().execute(
      `SELECT COUNT(*) total FROM users u JOIN profiles p ON p.id = u.id WHERE ${where.join(" AND ")}`,
      params,
    );
    res.json({
      success: true,
      data: {
        items: rows,
        page,
        page_size: pageSize,
        total: Number(totalRows[0]?.total || 0),
      },
      error: null,
    });
  } catch (error) {
    res
      .status(error.status || 400)
      .json({ error: error.message, code: error.code });
  }
});

app.post("/api/admin/access/administrators", requireAuth, async (req, res) => {
  try {
    await requireAccessCapability(req, "access.manage", "write");
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const fullName = String(req.body.full_name || "").trim() || email;
    const roleName = String(req.body.role_name || req.body.role || "").trim();
    const role = await accessRoleName(roleName);
    if (!email || !role)
      throw accessFailure(
        "A valid administrator email and role are required",
        400,
        "VALIDATION_ERROR",
      );
    const scope = await validateAccessTarget(
      req,
      {
        ...req.body,
        role_name: roleName,
        scope_type: req.body.scope_type || role.scope_type,
      },
      "write",
    );
    if (!canDelegateRole(req.user, roleName, scope.scope_type))
      throw accessFailure(
        "You are not authorised to delegate this role or scope",
      );
    const [existing] = await db().execute(
      "SELECT id, email, account_status FROM users WHERE email = ? LIMIT 1",
      [email],
    );
    let userId = existing[0]?.id || null;
    let invitation = null;
    const connection = await db().getConnection();
    try {
      await connection.beginTransaction();
      if (!userId) {
        userId = newId();
        const password = String(req.body.password || "");
        const temporaryHash = await passwordHash(
          password.length >= 8 ? password : randomBytes(32).toString("hex"),
        );
        await connection.execute(
          "INSERT INTO users (id, email, password_hash, email_confirmed_at, account_status) VALUES (?, ?, ?, ?, ?)",
          [
            userId,
            email,
            temporaryHash,
            password.length >= 8 ? new Date() : null,
            password.length >= 8 ? "active" : "invited",
          ],
        );
        await connection.execute(
          "INSERT INTO profiles (id, full_name, role, org_id, church_id) VALUES (?, ?, ?, ?, ?)",
          [userId, fullName, roleName, scope.org_id, scope.church_id],
        );
      }
      const assignmentId = newId();
      await connection.execute(
        "INSERT INTO access_assignments (id, user_id, role_name, scope_type, org_id, church_id, branch_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [
          assignmentId,
          userId,
          roleName,
          scope.scope_type,
          scope.org_id,
          scope.church_id,
          scope.branch_id,
          req.user.id,
        ],
      );
      if (!existing[0] && !String(req.body.password || "").trim()) {
        const rawToken = randomBytes(32).toString("hex");
        const tokenHash = createHash("sha256").update(rawToken).digest("hex");
        await connection.execute(
          "INSERT INTO access_invitations (id, email, full_name, phone, token_hash, role_name, scope_type, org_id, church_id, branch_id, invited_by, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))",
          [
            newId(),
            email,
            fullName,
            req.body.phone || null,
            tokenHash,
            roleName,
            scope.scope_type,
            scope.org_id,
            scope.church_id,
            scope.branch_id,
            req.user.id,
          ],
        );
        invitation = { token: rawToken, expires_in_days: 7 };
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    if (invitation?.token) {
      const rawToken = invitation.token;
      try {
        const delivery = await sendAdminInvitation({
          email,
          name: fullName,
          role: role.display_name || roleName,
          token: rawToken,
        });
        invitation = delivery.sent
          ? { expires_in_days: 7, delivered: true, delivery_mode: "smtp" }
          : {
              token: rawToken,
              expires_in_days: 7,
              delivered: false,
              delivery_mode: "manual",
            };
      } catch (mailError) {
        console.warn(
          `[mailer] administrator invitation was not delivered: ${mailError.message}`,
        );
        invitation = {
          token: rawToken,
          expires_in_days: 7,
          delivered: false,
          delivery_mode: "failed",
          email_delivery_error: true,
        };
      }
    }
    await writePlatformAudit(req, {
      action: existing[0]
        ? "access.assignment.created"
        : "administrator.created",
      entityType: existing[0] ? "access_assignments" : "users",
      entityId: userId,
      metadata: {
        email,
        role: roleName,
        scope,
        invitation_delivery: invitation?.delivery_mode || null,
      },
    });
    res
      .status(existing[0] ? 200 : 201)
      .json({
        success: true,
        data: {
          user_id: userId,
          existing_identity: Boolean(existing[0]),
          invitation,
        },
        error: null,
      });
  } catch (error) {
    res
      .status(error.status || 400)
      .json({ error: error.message, code: error.code });
  }
});

app.get(
  "/api/admin/access/administrators/:userId",
  requireAuth,
  async (req, res) => {
    try {
      await requireAccessCapability(req, "access.view");
      await assertVisibleAdministrator(req, req.params.userId);
      const [rows] = await db().execute(
        `SELECT u.id, u.email, u.account_status, u.email_confirmed_at, u.last_login_at, u.created_at, p.full_name, p.role, p.org_id, p.church_id, o.name AS organisation_name, c.name AS church_name FROM users u JOIN profiles p ON p.id = u.id LEFT JOIN organizations o ON o.id = p.org_id LEFT JOIN churches c ON c.id = p.church_id WHERE u.id = ? LIMIT 1`,
        [req.params.userId],
      );
      const [assignments] = await db().execute(
        `SELECT a.*, o.name AS organisation_name, c.name AS church_name, b.name AS branch_name FROM access_assignments a LEFT JOIN organizations o ON o.id = a.org_id LEFT JOIN churches c ON c.id = a.church_id LEFT JOIN church_branches b ON b.id = a.branch_id WHERE a.user_id = ? ORDER BY a.created_at DESC`,
        [req.params.userId],
      );
      const [direct] = await db().execute(
        `SELECT p.id, p.code, p.description, up.effect, up.created_at FROM user_permissions up JOIN permissions p ON p.id = up.permission_id WHERE up.user_id = ? ORDER BY p.code`,
        [req.params.userId],
      );
      const [inherited] = await db().execute(
        `SELECT p.id, p.code, p.description FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id JOIN profiles pr ON pr.role = rp.role_name WHERE pr.id = ? ORDER BY p.code`,
        [req.params.userId],
      );
      const [sessions] = await db().execute(
        "SELECT id, user_agent, ip_address, created_at, last_seen_at, revoked_at FROM access_sessions WHERE user_id = ? ORDER BY last_seen_at DESC LIMIT 25",
        [req.params.userId],
      );
      res.json({
        success: true,
        data: {
          administrator: rows[0],
          assignments,
          permissions: { direct, inherited },
          sessions,
        },
        error: null,
      });
    } catch (error) {
      res
        .status(error.status || 400)
        .json({ error: error.message, code: error.code });
    }
  },
);

app.put(
  "/api/admin/access/administrators/:userId/permissions",
  requireAuth,
  async (req, res) => {
    try {
      await requireAccessCapability(req, "access.manage", "write");
      const target = await assertVisibleAdministrator(req, req.params.userId);
      const ids = Array.isArray(req.body.permissions)
        ? req.body.permissions
        : [];
      const [valid] = ids.length
        ? await db().query(
            `SELECT id, code FROM permissions WHERE id IN (${ids.map(() => "?").join(",")})`,
            ids,
          )
        : [[]];
      if (valid.length !== ids.length)
        throw accessFailure(
          "One or more permissions are not supported by the permission directory",
          400,
          "VALIDATION_ERROR",
        );
      if (req.user.role !== "super_admin" && target.role === "super_admin")
        throw accessFailure(
          "Tenant administrators cannot change platform administrator permissions",
        );
      await db().execute("DELETE FROM user_permissions WHERE user_id = ?", [
        req.params.userId,
      ]);
      for (const permissionId of ids)
        await db().execute(
          "INSERT INTO user_permissions (user_id, permission_id, effect) VALUES (?, ?, 'allow')",
          [req.params.userId, permissionId],
        );
      await writePlatformAudit(req, {
        action: "access.user_permissions.updated",
        entityType: "users",
        entityId: req.params.userId,
        metadata: { permission_count: ids.length },
      });
      res.json({ success: true, data: { permission_ids: ids }, error: null });
    } catch (error) {
      res
        .status(error.status || 400)
        .json({ error: error.message, code: error.code });
    }
  },
);

app.patch(
  "/api/admin/access/administrators/:userId",
  requireAuth,
  async (req, res) => {
    try {
      await requireAccessCapability(req, "access.manage", "write");
      const target = await assertVisibleAdministrator(req, req.params.userId);
      const status = String(req.body.account_status || "").trim();
      if (!["active", "suspended"].includes(status))
        throw accessFailure(
          "Only active or suspended status is supported",
          400,
          "VALIDATION_ERROR",
        );
      if (status === "suspended" && target.role === "super_admin") {
        const [rows] = await db().execute(
          "SELECT COUNT(*) total FROM users u JOIN profiles p ON p.id = u.id WHERE p.role = 'super_admin' AND u.account_status = 'active'",
        );
        if (Number(rows[0]?.total || 0) <= 1)
          throw accessFailure(
            "The last active super administrator cannot be suspended",
            409,
            "LAST_SUPERADMIN_PROTECTED",
          );
      }
      await db().execute("UPDATE users SET account_status = ? WHERE id = ?", [
        status,
        req.params.userId,
      ]);
      if (status === "suspended")
        await db().execute(
          "UPDATE access_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL",
          [req.params.userId],
        );
      await writePlatformAudit(req, {
        action: `administrator.${status}`,
        entityType: "users",
        entityId: req.params.userId,
        metadata: { previous_status: target.account_status, status },
      });
      res.json({
        success: true,
        data: { id: req.params.userId, account_status: status },
        error: null,
      });
    } catch (error) {
      res
        .status(error.status || 400)
        .json({ error: error.message, code: error.code });
    }
  },
);

app.delete(
  "/api/admin/access/sessions/:sessionId",
  requireAuth,
  async (req, res) => {
    try {
      await requireAccessCapability(req, "access.manage", "write");
      const [rows] = await db().execute(
        "SELECT user_id FROM access_sessions WHERE id = ? LIMIT 1",
        [req.params.sessionId],
      );
      if (!rows[0])
        throw accessFailure("Session not found", 404, "RESOURCE_NOT_FOUND");
      await assertVisibleAdministrator(req, rows[0].user_id);
      await db().execute(
        "UPDATE access_sessions SET revoked_at = NOW() WHERE id = ?",
        [req.params.sessionId],
      );
      await writePlatformAudit(req, {
        action: "access.session.revoked",
        entityType: "access_sessions",
        entityId: req.params.sessionId,
        metadata: { user_id: rows[0].user_id },
      });
      res.json({ success: true, data: { revoked: true }, error: null });
    } catch (error) {
      res
        .status(error.status || 400)
        .json({ error: error.message, code: error.code });
    }
  },
);

app.get("/api/admin/access/roles", requireAuth, async (req, res) => {
  try {
    await requireAccessCapability(req, "access.view");
    const [rows] = await db().execute(
      `SELECT r.*, (SELECT COUNT(*) FROM role_permissions rp WHERE rp.role_name = r.name) permission_count, (SELECT COUNT(*) FROM access_assignments aa WHERE aa.role_name = r.name AND aa.status = 'active') assigned_count FROM access_roles r WHERE r.is_active = 1 ORDER BY r.is_system DESC, r.display_name`,
    );
    res.json({ success: true, data: rows, error: null });
  } catch (error) {
    res
      .status(error.status || 400)
      .json({ error: error.message, code: error.code });
  }
});

app.post("/api/admin/access/roles", requireAuth, async (req, res) => {
  try {
    await requireAccessCapability(req, "access.roles.manage", "write");
    if (req.user.role !== "super_admin")
      throw accessFailure(
        "Only platform administrators can create custom role templates",
      );
    const name = String(req.body.name || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_");
    const displayName = String(req.body.display_name || "").trim();
    if (!name || !displayName)
      throw accessFailure(
        "Role name and display name are required",
        400,
        "VALIDATION_ERROR",
      );
    await db().execute(
      "INSERT INTO access_roles (name, display_name, description, scope_type, is_system, created_by) VALUES (?, ?, ?, ?, 0, ?)",
      [
        name,
        displayName,
        req.body.description || null,
        req.body.scope_type || "church",
        req.user.id,
      ],
    );
    await writePlatformAudit(req, {
      action: "access.role.created",
      entityType: "access_roles",
      entityId: name,
      metadata: { display_name: displayName },
    });
    res.status(201).json({ success: true, data: { name }, error: null });
  } catch (error) {
    res
      .status(error.code === "ER_DUP_ENTRY" ? 409 : error.status || 400)
      .json({ error: error.message, code: error.code });
  }
});

app.patch(
  "/api/admin/access/roles/:roleName",
  requireAuth,
  async (req, res) => {
    try {
      await requireAccessCapability(req, "access.roles.manage", "write");
      const role = await accessRoleName(req.params.roleName);
      if (!role)
        throw accessFailure("Role not found", 404, "RESOURCE_NOT_FOUND");
      if (role.is_system)
        throw accessFailure("System roles are protected from metadata changes");
      await db().execute(
        "UPDATE access_roles SET display_name = COALESCE(?, display_name), description = COALESCE(?, description), scope_type = COALESCE(?, scope_type) WHERE name = ?",
        [
          req.body.display_name || null,
          req.body.description === undefined ? null : req.body.description,
          req.body.scope_type || null,
          req.params.roleName,
        ],
      );
      await writePlatformAudit(req, {
        action: "access.role.updated",
        entityType: "access_roles",
        entityId: req.params.roleName,
        metadata: req.body,
      });
      res.json({
        success: true,
        data: { name: req.params.roleName },
        error: null,
      });
    } catch (error) {
      res
        .status(error.status || 400)
        .json({ error: error.message, code: error.code });
    }
  },
);

app.post(
  "/api/admin/access/roles/:roleName/duplicate",
  requireAuth,
  async (req, res) => {
    try {
      await requireAccessCapability(req, "access.roles.manage", "write");
      if (req.user.role !== "super_admin")
        throw accessFailure(
          "Only platform administrators can duplicate role templates",
        );
      const source = await accessRoleName(req.params.roleName);
      if (!source)
        throw accessFailure("Role not found", 404, "RESOURCE_NOT_FOUND");
      const name = String(req.body.name || `${source.name}_copy`)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, "_");
      const displayName = String(
        req.body.display_name || `${source.display_name} copy`,
      ).trim();
      await db().execute(
        "INSERT INTO access_roles (name, display_name, description, scope_type, is_system, created_by) VALUES (?, ?, ?, ?, 0, ?)",
        [name, displayName, source.description, source.scope_type, req.user.id],
      );
      await db().execute(
        `INSERT INTO role_permissions (role_name, permission_id) SELECT ?, permission_id FROM role_permissions WHERE role_name = ?`,
        [name, source.name],
      );
      await writePlatformAudit(req, {
        action: "access.role.duplicated",
        entityType: "access_roles",
        entityId: name,
        metadata: { source_role: source.name },
      });
      res.status(201).json({ success: true, data: { name }, error: null });
    } catch (error) {
      res
        .status(error.code === "ER_DUP_ENTRY" ? 409 : error.status || 400)
        .json({ error: error.message, code: error.code });
    }
  },
);

app.delete(
  "/api/admin/access/roles/:roleName",
  requireAuth,
  async (req, res) => {
    try {
      await requireAccessCapability(req, "access.roles.manage", "write");
      if (req.user.role !== "super_admin")
        throw accessFailure(
          "Only platform administrators can archive custom roles",
        );
      const role = await accessRoleName(req.params.roleName);
      if (!role)
        throw accessFailure("Role not found", 404, "RESOURCE_NOT_FOUND");
      if (role.is_system)
        throw accessFailure("System roles cannot be archived");
      const [assignments] = await db().execute(
        "SELECT COUNT(*) total FROM access_assignments WHERE role_name = ? AND status = 'active'",
        [role.name],
      );
      if (Number(assignments[0]?.total || 0))
        throw accessFailure(
          "A role with active assignments cannot be archived",
          409,
          "ROLE_IN_USE",
        );
      await db().execute(
        "UPDATE access_roles SET is_active = 0 WHERE name = ?",
        [role.name],
      );
      await writePlatformAudit(req, {
        action: "access.role.archived",
        entityType: "access_roles",
        entityId: role.name,
      });
      res.json({ success: true, data: { archived: true }, error: null });
    } catch (error) {
      res
        .status(error.status || 400)
        .json({ error: error.message, code: error.code });
    }
  },
);

app.put(
  "/api/admin/access/roles/:roleName/permissions",
  requireAuth,
  async (req, res) => {
    try {
      await requireAccessCapability(req, "access.roles.manage", "write");
      const role = await accessRoleName(req.params.roleName);
      if (!role)
        throw accessFailure("Role not found", 404, "RESOURCE_NOT_FOUND");
      if (role.is_system && req.user.role !== "super_admin")
        throw accessFailure("System roles are protected");
      const ids = Array.isArray(req.body.permission_ids)
        ? [...new Set(req.body.permission_ids)]
        : [];
      const [valid] = ids.length
        ? await db().query(
            `SELECT id FROM permissions WHERE id IN (${ids.map(() => "?").join(",")})`,
            ids,
          )
        : [[]];
      if (valid.length !== ids.length)
        throw accessFailure(
          "One or more permissions are not supported by the permission directory",
          400,
          "VALIDATION_ERROR",
        );
      await db().execute("DELETE FROM role_permissions WHERE role_name = ?", [
        req.params.roleName,
      ]);
      for (const id of ids)
        await db().execute(
          "INSERT INTO role_permissions (role_name, permission_id) VALUES (?, ?)",
          [req.params.roleName, id],
        );
      await writePlatformAudit(req, {
        action: "access.role.permissions_updated",
        entityType: "access_roles",
        entityId: req.params.roleName,
        metadata: { permission_count: ids.length },
      });
      res.json({
        success: true,
        data: { role_name: req.params.roleName, permission_ids: ids },
        error: null,
      });
    } catch (error) {
      res
        .status(error.status || 400)
        .json({ error: error.message, code: error.code });
    }
  },
);

app.get("/api/admin/access/permissions", requireAuth, async (req, res) => {
  try {
    await requireAccessCapability(req, "access.view");
    const [rows] = await db().execute(
      `SELECT p.id, p.code, p.description, SUBSTRING_INDEX(p.code, '.', 1) AS module, COUNT(DISTINCT rp.role_name) AS role_count FROM permissions p LEFT JOIN role_permissions rp ON rp.permission_id = p.id GROUP BY p.id, p.code, p.description ORDER BY module, p.code`,
    );
    res.json({ success: true, data: rows, error: null });
  } catch (error) {
    res
      .status(error.status || 400)
      .json({ error: error.message, code: error.code });
  }
});

app.get("/api/admin/access/assignments", requireAuth, async (req, res) => {
  try {
    await requireAccessCapability(req, "access.view");
    const scope = accessDirectoryScope(req.user, "p");
    const [rows] = await db().execute(
      `SELECT a.*, u.email, p.full_name, r.display_name AS role_display_name, o.name AS organisation_name, c.name AS church_name, b.name AS branch_name FROM access_assignments a JOIN users u ON u.id = a.user_id JOIN profiles p ON p.id = u.id LEFT JOIN access_roles r ON r.name = a.role_name LEFT JOIN organizations o ON o.id = a.org_id LEFT JOIN churches c ON c.id = a.church_id LEFT JOIN church_branches b ON b.id = a.branch_id WHERE a.status = 'active' AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = a.user_id AND ${scope.sql}) ORDER BY a.created_at DESC`,
      scope.params,
    );
    res.json({ success: true, data: rows, error: null });
  } catch (error) {
    res
      .status(error.status || 400)
      .json({ error: error.message, code: error.code });
  }
});

app.delete(
  "/api/admin/access/assignments/:assignmentId",
  requireAuth,
  async (req, res) => {
    try {
      await requireAccessCapability(req, "access.manage", "write");
      const [rows] = await db().execute(
        "SELECT user_id, role_name, scope_type, org_id, church_id, branch_id FROM access_assignments WHERE id = ? AND status = 'active' LIMIT 1",
        [req.params.assignmentId],
      );
      if (!rows[0])
        throw accessFailure("Assignment not found", 404, "RESOURCE_NOT_FOUND");
      await assertVisibleAdministrator(req, rows[0].user_id);
      if (!canDelegateRole(req.user, rows[0].role_name, rows[0].scope_type))
        throw accessFailure("You are not authorised to revoke this assignment");
      await db().execute(
        "UPDATE access_assignments SET status = 'revoked', revoked_at = NOW() WHERE id = ?",
        [req.params.assignmentId],
      );
      await writePlatformAudit(req, {
        action: "access.assignment.revoked",
        entityType: "access_assignments",
        entityId: req.params.assignmentId,
        metadata: rows[0],
      });
      res.json({ success: true, data: { revoked: true }, error: null });
    } catch (error) {
      res
        .status(error.status || 400)
        .json({ error: error.message, code: error.code });
    }
  },
);

app.get("/api/admin/access/audit", requireAuth, async (req, res) => {
  try {
    await requireAccessCapability(req, "access.audit.view");
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(req.query.limit || "50", 10) || 50),
    );
    if (
      req.user.role === "super_admin" &&
      req.user.active_workspace?.type === "platform"
    ) {
      const [rows] = await db().execute(
        `SELECT l.*, u.email AS actor_email, p.full_name AS actor_name FROM platform_activity_logs l LEFT JOIN users u ON u.id = l.actor_id LEFT JOIN profiles p ON p.id = l.actor_id ORDER BY l.created_at DESC LIMIT ?`,
        [limit],
      );
      return res.json({ success: true, data: rows, error: null });
    }
    const scope = accessDirectoryScope(req.user, "p");
    const [rows] = await db().execute(
      `SELECT l.*, u.email AS actor_email, p.full_name AS actor_name FROM activity_logs l LEFT JOIN users u ON u.id = l.actor_id LEFT JOIN profiles p ON p.id = l.actor_id WHERE l.entity_type IN ('users', 'access_assignments', 'access_roles') AND EXISTS (SELECT 1 FROM profiles p_scope WHERE p_scope.id = l.actor_id AND ${scope.sql.replaceAll("p.", "p_scope.")}) ORDER BY l.created_at DESC LIMIT ?`,
      [...scope.params, limit],
    );
    res.json({ success: true, data: rows, error: null });
  } catch (error) {
    res
      .status(error.status || 400)
      .json({ error: error.message, code: error.code });
  }
});

app.get(
  "/api/admin/platform/dashboard",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const period = dashboardPeriod(req.query);
      const [organisationRows] = await db().execute(
        `SELECT COUNT(*) AS total,
              SUM(CASE WHEN platform_status = 'active' THEN 1 ELSE 0 END) AS active,
              SUM(CASE WHEN platform_status = 'suspended' THEN 1 ELSE 0 END) AS suspended
         FROM organizations`,
      );
      const [churchRows] = await db().execute(
        `SELECT COUNT(*) AS total,
              SUM(CASE WHEN platform_status = 'active' THEN 1 ELSE 0 END) AS active,
              SUM(CASE WHEN platform_status = 'suspended' THEN 1 ELSE 0 END) AS suspended
         FROM churches`,
      );
      const [branchRows] = await db().execute(
        "SELECT COUNT(*) AS total, SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active FROM church_branches",
      );
      const [memberRows] = await db().execute(
        "SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active FROM church_members",
      );
      const [administratorRows] = await db().execute(
        "SELECT COUNT(*) AS total FROM profiles WHERE role <> 'church_member'",
      );
      const [mobileRows] = await db().execute(
        "SELECT COUNT(DISTINCT user_id) AS total FROM mobile_devices WHERE revoked_at IS NULL AND last_seen_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)",
      );
      const [mobileActivationRows] = await db().execute(
        "SELECT COUNT(DISTINCT user_id) AS total, COUNT(*) AS devices, SUM(platform = 'android') AS android, SUM(platform = 'ios') AS ios FROM mobile_devices WHERE revoked_at IS NULL",
      );
      const [subscriptionRows] = await db().execute(
        `SELECT status, COUNT(*) AS total
         FROM church_subscriptions
        GROUP BY status
        ORDER BY status ASC`,
      );
      const [recentChurches] = await db().execute(
        `SELECT c.id, c.name, c.slug, c.platform_status, c.created_at, c.city, c.country,
              o.id AS organisation_id, o.name AS organisation_name, cs.status AS subscription_status,
              (SELECT COUNT(*) FROM church_branches b WHERE b.church_id = c.id) AS branch_count,
              (SELECT COUNT(*) FROM church_members m WHERE m.church_id = c.id AND m.status = 'active') AS active_member_count
         FROM churches c
         JOIN organizations o ON o.id = c.org_id
         LEFT JOIN church_subscriptions cs ON cs.church_id = c.id
        WHERE c.created_at BETWEEN ? AND ?
        ORDER BY c.created_at DESC
        LIMIT 5`,
        [period.from, period.to],
      );
      const [recentActivity] = await db().execute(
        `SELECT pal.id, pal.action, pal.entity_type, pal.entity_id, pal.metadata_json, pal.created_at,
              u.email AS actor_email,
              COALESCE(p.full_name, u.email) AS actor_name
         FROM platform_activity_logs pal
         LEFT JOIN users u ON u.id = pal.actor_id
         LEFT JOIN profiles p ON p.id = pal.actor_id
        WHERE pal.created_at BETWEEN ? AND ?
        ORDER BY pal.created_at DESC
        LIMIT 5`,
        [period.from, period.to],
      );
      const [periodRows] = await db().execute(
        `SELECT
        (SELECT COUNT(*) FROM organizations WHERE created_at BETWEEN ? AND ?) AS organisations,
        (SELECT COUNT(*) FROM churches WHERE created_at BETWEEN ? AND ?) AS churches,
        (SELECT COUNT(*) FROM church_branches WHERE created_at BETWEEN ? AND ?) AS branches,
        (SELECT COUNT(*) FROM church_members WHERE created_at BETWEEN ? AND ?) AS members,
        (SELECT COUNT(*) FROM church_members WHERE status = 'active' AND created_at BETWEEN ? AND ?) AS active_members,
        (SELECT COUNT(*) FROM profiles WHERE role <> 'church_member' AND created_at BETWEEN ? AND ?) AS administrators,
        (SELECT COUNT(DISTINCT user_id) FROM mobile_devices WHERE created_at BETWEEN ? AND ?) AS mobile_accounts`,
        [
          period.from,
          period.to,
          period.from,
          period.to,
          period.from,
          period.to,
          period.from,
          period.to,
          period.from,
          period.to,
          period.from,
          period.to,
          period.from,
          period.to,
        ],
      );
      const [previousPeriodRows] = await db().execute(
        `SELECT
        (SELECT COUNT(*) FROM organizations WHERE created_at BETWEEN ? AND ?) AS organisations,
        (SELECT COUNT(*) FROM churches WHERE created_at BETWEEN ? AND ?) AS churches,
        (SELECT COUNT(*) FROM church_branches WHERE created_at BETWEEN ? AND ?) AS branches,
        (SELECT COUNT(*) FROM church_members WHERE created_at BETWEEN ? AND ?) AS members,
        (SELECT COUNT(*) FROM church_members WHERE status = 'active' AND created_at BETWEEN ? AND ?) AS active_members,
        (SELECT COUNT(*) FROM profiles WHERE role <> 'church_member' AND created_at BETWEEN ? AND ?) AS administrators,
        (SELECT COUNT(DISTINCT user_id) FROM mobile_devices WHERE created_at BETWEEN ? AND ?) AS mobile_accounts`,
        [
          period.previous_from,
          period.previous_to,
          period.previous_from,
          period.previous_to,
          period.previous_from,
          period.previous_to,
          period.previous_from,
          period.previous_to,
          period.previous_from,
          period.previous_to,
          period.previous_from,
          period.previous_to,
          period.previous_from,
          period.previous_to,
        ],
      );
      const adjustedCreatedAt = `COALESCE(CONVERT_TZ(created_at, '+00:00', ?), DATE_ADD(created_at, INTERVAL ${Number(period.timezone_offset_minutes) || 0} MINUTE))`;
      const bucketExpression =
        period.granularity === "hour"
          ? `DATE_FORMAT(${adjustedCreatedAt}, '%Y-%m-%d %H:00')`
          : period.granularity === "month"
            ? `DATE_FORMAT(${adjustedCreatedAt}, '%Y-%m-01')`
            : period.granularity === "week"
              ? `DATE_FORMAT(DATE_SUB(DATE(${adjustedCreatedAt}), INTERVAL WEEKDAY(DATE(${adjustedCreatedAt})) DAY), '%Y-%m-%d')`
              : `DATE_FORMAT(${adjustedCreatedAt}, '%Y-%m-%d')`;
      const growthQuery = (table) => {
        const timezoneParams = Array.from(
          { length: (bucketExpression.match(/\?/g) || []).length },
          () => period.timezone,
        );
        return db().execute(
          `SELECT ${bucketExpression} AS bucket, COUNT(*) AS total FROM ${table} WHERE created_at BETWEEN ? AND ? GROUP BY bucket ORDER BY bucket ASC`,
          [...timezoneParams, period.from, period.to],
        );
      };
      const [organisationGrowth, churchGrowth, branchGrowth, memberGrowth] =
        await Promise.all([
          growthQuery("organizations"),
          growthQuery("churches"),
          growthQuery("church_branches"),
          growthQuery("church_members"),
        ]);
      const registrationSources = [
        ["organisations", "organizations"],
        ["churches", "churches"],
        ["branches", "church_branches"],
        ["members", "church_members"],
      ];
      const registrationAnalytics = {};
      await Promise.all(
        registrationSources.map(async ([key, table]) => {
          const [baselineRows] = await db().execute(
            `SELECT COUNT(*) AS total FROM ${table} WHERE created_at < ?`,
            [period.from],
          );
          const [newRows] = await growthQuery(table);
          const newTimeline = completeTimeline(period, newRows);
          let cumulative = Number(baselineRows[0]?.total || 0);
          registrationAnalytics[key] = {
            baseline: cumulative,
            cumulative: newTimeline.map((item) => ({
              ...item,
              total:
                item.total === null
                  ? null
                  : (cumulative += Number(item.total || 0)),
            })),
            new_registrations: newTimeline,
          };
        }),
      );
      const [mobileBaselineRows] = await db().execute(
        "SELECT COUNT(*) AS total FROM (SELECT user_id, MIN(created_at) AS first_registered_at FROM mobile_devices GROUP BY user_id) AS registrations WHERE first_registered_at < ?",
        [period.from],
      );
      const [mobileNewRows] = await db().execute(
        `SELECT ${bucketExpression.replaceAll("created_at", "first_registered_at")} AS bucket, COUNT(*) AS total FROM (SELECT user_id, MIN(created_at) AS first_registered_at FROM mobile_devices GROUP BY user_id) AS registrations WHERE first_registered_at BETWEEN ? AND ? GROUP BY bucket ORDER BY bucket ASC`,
        [
          ...Array.from(
            { length: (bucketExpression.match(/\?/g) || []).length },
            () => period.timezone,
          ),
          period.from,
          period.to,
        ],
      );
      const mobileTimeline = completeTimeline(period, mobileNewRows);
      let mobileCumulative = Number(mobileBaselineRows[0]?.total || 0);
      registrationAnalytics.activated_mobile_accounts = {
        baseline: mobileCumulative,
        cumulative: mobileTimeline.map((item) => ({
          ...item,
          total:
            item.total === null
              ? null
              : (mobileCumulative += Number(item.total || 0)),
        })),
        new_registrations: mobileTimeline,
      };
      const [subscriptionLifecycleRows] = await db().execute(
        `SELECT event_type, COUNT(*) AS total FROM subscription_events WHERE created_at BETWEEN ? AND ? GROUP BY event_type ORDER BY total DESC`,
        [period.from, period.to],
      );
      const [attentionRows] = await db().execute(
        `SELECT
      (SELECT COUNT(*) FROM church_subscriptions WHERE status = 'trialing' AND current_period_end BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 14 DAY)) AS expiring_trials,
      (SELECT COUNT(*) FROM church_subscriptions WHERE status IN ('past_due', 'incomplete')) AS past_due_subscriptions,
      (SELECT COUNT(*) FROM subscription_events WHERE event_type LIKE '%payment_failed%' AND created_at BETWEEN ? AND ?) AS failed_payments,
      (SELECT COUNT(*) FROM sermon_processing_jobs WHERE status = 'failed') AS failed_sermon_jobs,
      (SELECT COUNT(*) FROM churches WHERE platform_status = 'suspended') AS suspended_churches,
      (SELECT COUNT(*) FROM membership_applications WHERE status IN ('pending', 'under_review')) AS pending_membership_actions`,
        [period.from, period.to],
      );
      const [countryRows] = await db()
        .execute(`SELECT COALESCE(NULLIF(TRIM(o.country), ''), NULLIF(TRIM(c.country), ''), NULLIF(TRIM(b.country), ''), 'Unknown') AS country,
      COUNT(DISTINCT o.id) AS organisations, COUNT(DISTINCT c.id) AS churches, COUNT(DISTINCT b.id) AS branches,
      COUNT(DISTINCT CASE WHEN m.status = 'active' THEN m.id END) AS members,
      COUNT(DISTINCT CASE WHEN cs.status IN ('active', 'trialing') THEN cs.id END) AS active_subscriptions
      FROM organizations o LEFT JOIN churches c ON c.org_id = o.id LEFT JOIN church_branches b ON b.church_id = c.id
      LEFT JOIN church_members m ON m.church_id = c.id LEFT JOIN church_subscriptions cs ON cs.church_id = c.id
      GROUP BY country ORDER BY churches DESC, country ASC`);
      let database = "ok";
      try {
        await db().execute("SELECT 1 AS healthy");
      } catch {
        database = "error";
      }
      let stripeConfigured = false;
      try {
        const [integrationRows] = await db().execute(
          "SELECT stripe_enabled FROM platform_integrations WHERE id = 1 LIMIT 1",
        );
        stripeConfigured = Boolean(integrationRows[0]?.stripe_enabled);
      } catch {
        stripeConfigured = false;
      }
      const toNumber = (value) => Number(value || 0);
      const subscriptions = Object.fromEntries(
        subscriptionRows.map((row) => [row.status, toNumber(row.total)]),
      );
      const recentActivityWithLabels = recentActivity.map((item) => ({
        ...item,
        action_label: humanPlatformAction(item.action),
      }));
      res.json({
        success: true,
        data: {
          as_of: new Date().toISOString(),
          period,
          metrics: {
            organisations: {
              total: toNumber(organisationRows[0]?.total),
              active: toNumber(organisationRows[0]?.active),
              suspended: toNumber(organisationRows[0]?.suspended),
            },
            churches: {
              total: toNumber(churchRows[0]?.total),
              active: toNumber(churchRows[0]?.active),
              suspended: toNumber(churchRows[0]?.suspended),
            },
            branches: {
              total: toNumber(branchRows[0]?.total),
              active: toNumber(branchRows[0]?.active),
            },
            members: {
              total: toNumber(memberRows[0]?.total),
              active: toNumber(memberRows[0]?.active),
            },
            administrators: toNumber(administratorRows[0]?.total),
            active_mobile_users_30d: toNumber(mobileRows[0]?.total),
            activated_mobile_accounts: toNumber(mobileActivationRows[0]?.total),
            registered_mobile_devices: toNumber(
              mobileActivationRows[0]?.devices,
            ),
            android_devices: toNumber(mobileActivationRows[0]?.android),
            ios_devices: toNumber(mobileActivationRows[0]?.ios),
          },
          period_metrics: {
            current: periodRows[0] || {},
            previous: previousPeriodRows[0] || {},
          },
          growth: {
            organisations: completeTimeline(period, organisationGrowth[0]),
            churches: completeTimeline(period, churchGrowth[0]),
            branches: completeTimeline(period, branchGrowth[0]),
            members: completeTimeline(period, memberGrowth[0]),
          },
          registration_analytics: registrationAnalytics,
          subscriptions,
          subscription_lifecycle: subscriptionLifecycleRows,
          geography: countryRows,
          attention: {
            expiring_trials: Number(attentionRows[0]?.expiring_trials || 0),
            past_due_subscriptions: Number(
              attentionRows[0]?.past_due_subscriptions || 0,
            ),
            failed_payments: Number(attentionRows[0]?.failed_payments || 0),
            failed_sermon_jobs: Number(
              attentionRows[0]?.failed_sermon_jobs || 0,
            ),
            suspended_churches: Number(
              attentionRows[0]?.suspended_churches || 0,
            ),
            pending_membership_actions: Number(
              attentionRows[0]?.pending_membership_actions || 0,
            ),
          },
          recent_churches: recentChurches,
          recent_activity: recentActivityWithLabels,
          revenue: {
            available: false,
            value_minor: null,
            currency: null,
            reason: stripeConfigured
              ? "Stripe is configured, but verified revenue aggregation has not been implemented."
              : "Verified billing aggregation is not configured.",
          },
          system_health: {
            api: "ok",
            database,
            as_of: new Date().toISOString(),
          },
        },
        error: null,
      });
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_DASHBOARD_FAILED",
        });
    }
  },
);

app.get(
  "/api/admin/platform/audit",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const { page, pageSize, offset } = adminPagination(req.query);
      const where = ["1 = 1"];
      const params = [];
      const q = String(req.query.q || "").trim();
      const action = String(req.query.action || "").trim();
      const entityType = String(req.query.entity_type || "").trim();
      const actor = String(req.query.actor || "").trim();
      if (q) {
        where.push(
          "(pal.action LIKE ? OR pal.entity_type LIKE ? OR pal.entity_id LIKE ? OR u.email LIKE ? OR p.full_name LIKE ?)",
        );
        params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
      }
      if (action) {
        where.push("pal.action = ?");
        params.push(action);
      }
      if (entityType) {
        where.push("pal.entity_type = ?");
        params.push(entityType);
      }
      if (actor) {
        where.push("(u.email LIKE ? OR p.full_name LIKE ?)");
        params.push(`%${actor}%`, `%${actor}%`);
      }
      if (req.query.from) {
        where.push("pal.created_at >= ?");
        params.push(`${String(req.query.from).slice(0, 10)} 00:00:00`);
      }
      if (req.query.to) {
        where.push("pal.created_at <= ?");
        params.push(`${String(req.query.to).slice(0, 10)} 23:59:59`);
      }
      const [rows] = await db().execute(
        `SELECT pal.id, pal.action, pal.entity_type, pal.entity_id, pal.metadata_json, pal.created_at, u.email AS actor_email, COALESCE(p.full_name, u.email) AS actor_name FROM platform_activity_logs pal LEFT JOIN users u ON u.id = pal.actor_id LEFT JOIN profiles p ON p.id = pal.actor_id WHERE ${where.join(" AND ")} ORDER BY pal.created_at DESC, pal.id DESC LIMIT ? OFFSET ?`,
        [...params, pageSize, offset],
      );
      const [countRows] = await db().execute(
        `SELECT COUNT(*) AS total FROM platform_activity_logs pal LEFT JOIN users u ON u.id = pal.actor_id LEFT JOIN profiles p ON p.id = pal.actor_id WHERE ${where.join(" AND ")}`,
        params,
      );
      res.json({
        success: true,
        data: {
          items: rows.map((item) => ({
            ...item,
            action_label: humanPlatformAction(item.action),
          })),
          page,
          page_size: pageSize,
          total: Number(countRows[0]?.total || 0),
        },
        error: null,
      });
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_AUDIT_FAILED",
        });
    }
  },
);

app.get(
  "/api/admin/platform/analytics/mobile",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const period = dashboardPeriod(req.query);
      const [eligibleRows] = await db().execute(
        "SELECT COUNT(*) AS total FROM church_members WHERE status = 'active'",
      );
      const [activatedRows] = await db().execute(
        "SELECT COUNT(DISTINCT cm.user_id) AS total FROM church_memberships cm JOIN mobile_devices md ON md.user_id = cm.user_id WHERE md.revoked_at IS NULL",
      );
      const [activityRows] = await db().execute(
        "SELECT COUNT(DISTINCT CASE WHEN md.last_seen_at >= DATE_SUB(NOW(), INTERVAL 1 DAY) THEN md.user_id END) AS daily, COUNT(DISTINCT CASE WHEN md.last_seen_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN md.user_id END) AS weekly, COUNT(DISTINCT CASE WHEN md.last_seen_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN md.user_id END) AS monthly, COUNT(DISTINCT md.user_id) AS accounts, COUNT(md.id) AS devices FROM mobile_devices md WHERE md.revoked_at IS NULL",
      );
      const [platformRows] = await db().execute(
        "SELECT platform, COUNT(*) AS devices, COUNT(DISTINCT user_id) AS accounts FROM mobile_devices WHERE revoked_at IS NULL GROUP BY platform ORDER BY devices DESC",
      );
      const [newRows] = await db().execute(
        "SELECT COUNT(DISTINCT user_id) AS accounts, COUNT(*) AS devices FROM mobile_devices WHERE created_at BETWEEN ? AND ?",
        [period.from, period.to],
      );
      const [applicationRows] = await db().execute(
        "SELECT COUNT(*) AS submitted, SUM(status IN ('approved', 'active')) AS approved, SUM(status IN ('pending', 'under_review')) AS pending FROM membership_applications WHERE created_at BETWEEN ? AND ?",
        [period.from, period.to],
      );
      const [trendRows] = await db().execute(
        "SELECT DATE(created_at) AS bucket, COUNT(DISTINCT user_id) AS accounts FROM mobile_devices WHERE created_at BETWEEN ? AND ? GROUP BY DATE(created_at) ORDER BY bucket ASC",
        [period.from, period.to],
      );
      const eligible = Number(eligibleRows[0]?.total || 0);
      const activated = Number(activatedRows[0]?.total || 0);
      const applications = applicationRows[0] || {};
      res.json({
        success: true,
        data: {
          period,
          snapshot: {
            eligible_members: eligible,
            activated_accounts: activated,
            activation_percentage: eligible
              ? Number(((activated / eligible) * 100).toFixed(1))
              : 0,
            daily_active_users: Number(activityRows[0]?.daily || 0),
            weekly_active_users: Number(activityRows[0]?.weekly || 0),
            monthly_active_users: Number(activityRows[0]?.monthly || 0),
            registered_devices: Number(activityRows[0]?.devices || 0),
          },
          platform_distribution: platformRows,
          new_registrations: newRows[0] || {},
          membership: {
            submitted: Number(applications.submitted || 0),
            approved: Number(applications.approved || 0),
            pending: Number(applications.pending || 0),
            approval_percentage: Number(applications.submitted || 0)
              ? Number(
                  (
                    (Number(applications.approved || 0) /
                      Number(applications.submitted)) *
                    100
                  ).toFixed(1),
                )
              : 0,
          },
          trend: trendRows,
        },
        error: null,
      });
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_MOBILE_ANALYTICS_FAILED",
        });
    }
  },
);

app.get(
  "/api/admin/platform/analytics/subscriptions",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const [statusRows] = await db().execute(
        "SELECT status, COUNT(*) AS total FROM church_subscriptions GROUP BY status ORDER BY status ASC",
      );
      const [planRows] = await db().execute(
        "SELECT sp.id, sp.name, sp.code, sp.currency, sp.price_minor, sp.billing_interval, COUNT(cs.id) AS subscriptions FROM subscription_plans sp LEFT JOIN church_subscriptions cs ON cs.plan_id = sp.id GROUP BY sp.id, sp.name, sp.code, sp.currency, sp.price_minor, sp.billing_interval ORDER BY subscriptions DESC, sp.name ASC",
      );
      const [mrrRows] = await db().execute(
        "SELECT sp.currency, SUM(CASE WHEN cs.status = 'active' AND sp.billing_interval = 'year' THEN sp.price_minor / 12 ELSE sp.price_minor END) AS monthly_value_minor, COUNT(*) AS paying_churches FROM church_subscriptions cs JOIN subscription_plans sp ON sp.id = cs.plan_id WHERE cs.status = 'active' AND sp.price_minor > 0 GROUP BY sp.currency ORDER BY sp.currency ASC",
      );
      const [renewalRows] = await db().execute(
        "SELECT cs.id, c.id AS church_id, c.name AS church_name, cs.current_period_end, sp.name AS plan_name, sp.currency, sp.price_minor, sp.billing_interval FROM church_subscriptions cs JOIN churches c ON c.id = cs.church_id JOIN subscription_plans sp ON sp.id = cs.plan_id WHERE cs.status IN ('active', 'trialing') AND cs.current_period_end BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 30 DAY) ORDER BY cs.current_period_end ASC LIMIT 25",
      );
      const [failedRows] = await db().execute(
        "SELECT COUNT(*) AS total FROM subscription_events WHERE event_type = 'invoice.payment_failed' AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)",
      );
      const statuses = Object.fromEntries(
        statusRows.map((row) => [row.status, Number(row.total || 0)]),
      );
      const currencies = [...new Set(mrrRows.map((row) => row.currency))];
      res.json({
        success: true,
        data: {
          statuses,
          plan_distribution: planRows,
          mrr_by_currency: mrrRows.map((row) => ({
            ...row,
            monthly_value_minor: Number(row.monthly_value_minor || 0),
          })),
          revenue: {
            recurring_available: Boolean(mrrRows.length),
            actual_collected_available: false,
            actual_collected_reason:
              "Verified invoice aggregation and refund reconciliation are not yet implemented.",
            multi_currency: currencies.length > 1,
            combined_mrr_available: currencies.length <= 1,
          },
          attention: {
            upcoming_renewals: renewalRows.length,
            failed_payments_30d: Number(failedRows[0]?.total || 0),
          },
          upcoming_renewals: renewalRows,
          trial_conversion: {
            available: false,
            reason: "Trial-to-paid cohort history is not yet recorded.",
          },
        },
        error: null,
      });
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_SUBSCRIPTION_ANALYTICS_FAILED",
        });
    }
  },
);

const GEOGRAPHY_METRICS = [
  "organisations",
  "churches",
  "branches",
  "members",
  "active_subscriptions",
  "activated_mobile_accounts",
];

function geographySourceDefinitions() {
  return {
    organisations: {
      from: "organizations o",
      id: "o.id",
      created: "o.created_at",
      country: "COALESCE(NULLIF(TRIM(o.country), ''), 'Unknown')",
      code: "NULLIF(TRIM(o.country_code), '')",
      region: "COALESCE(NULLIF(TRIM(o.region), ''), 'Unknown')",
      city: "COALESCE(NULLIF(TRIM(o.city), ''), 'Unknown')",
      where: [],
    },
    churches: {
      from: "churches c JOIN organizations o ON o.id = c.org_id",
      id: "c.id",
      created: "c.created_at",
      country:
        "COALESCE(NULLIF(TRIM(c.country), ''), NULLIF(TRIM(o.country), ''), 'Unknown')",
      code: "COALESCE(NULLIF(TRIM(c.country_code), ''), NULLIF(TRIM(o.country_code), ''))",
      region:
        "COALESCE(NULLIF(TRIM(c.region), ''), NULLIF(TRIM(o.region), ''), 'Unknown')",
      city: "COALESCE(NULLIF(TRIM(c.city), ''), NULLIF(TRIM(o.city), ''), 'Unknown')",
      where: [],
    },
    branches: {
      from: "church_branches b JOIN churches c ON c.id = b.church_id JOIN organizations o ON o.id = c.org_id",
      id: "b.id",
      created: "b.created_at",
      country:
        "COALESCE(NULLIF(TRIM(b.country), ''), NULLIF(TRIM(c.country), ''), NULLIF(TRIM(o.country), ''), 'Unknown')",
      code: "COALESCE(NULLIF(TRIM(b.country_code), ''), NULLIF(TRIM(c.country_code), ''), NULLIF(TRIM(o.country_code), ''))",
      region:
        "COALESCE(NULLIF(TRIM(b.region), ''), NULLIF(TRIM(c.region), ''), NULLIF(TRIM(o.region), ''), 'Unknown')",
      city: "COALESCE(NULLIF(TRIM(b.city), ''), NULLIF(TRIM(c.city), ''), NULLIF(TRIM(o.city), ''), 'Unknown')",
      where: [],
    },
    members: {
      from: "church_members m JOIN churches c ON c.id = m.church_id JOIN organizations o ON o.id = c.org_id LEFT JOIN church_branches b ON b.id = m.branch_id",
      id: "m.id",
      created: "m.created_at",
      country:
        "COALESCE(NULLIF(TRIM(b.country), ''), NULLIF(TRIM(c.country), ''), NULLIF(TRIM(o.country), ''), 'Unknown')",
      code: "COALESCE(NULLIF(TRIM(b.country_code), ''), NULLIF(TRIM(c.country_code), ''), NULLIF(TRIM(o.country_code), ''))",
      region:
        "COALESCE(NULLIF(TRIM(b.region), ''), NULLIF(TRIM(c.region), ''), NULLIF(TRIM(o.region), ''), 'Unknown')",
      city: "COALESCE(NULLIF(TRIM(b.city), ''), NULLIF(TRIM(c.city), ''), NULLIF(TRIM(o.city), ''), 'Unknown')",
      where: [],
    },
    active_subscriptions: {
      from: "church_subscriptions cs JOIN churches c ON c.id = cs.church_id JOIN organizations o ON o.id = c.org_id",
      id: "cs.id",
      created: "cs.created_at",
      country:
        "COALESCE(NULLIF(TRIM(o.country), ''), NULLIF(TRIM(c.country), ''), 'Unknown')",
      code: "COALESCE(NULLIF(TRIM(o.country_code), ''), NULLIF(TRIM(c.country_code), ''))",
      region:
        "COALESCE(NULLIF(TRIM(o.region), ''), NULLIF(TRIM(c.region), ''), 'Unknown')",
      city: "COALESCE(NULLIF(TRIM(o.city), ''), NULLIF(TRIM(c.city), ''), 'Unknown')",
      where: ["cs.status IN ('active', 'trialing')"],
    },
    activated_mobile_accounts: {
      from: "(SELECT user_id, MIN(created_at) AS first_registered_at FROM mobile_devices WHERE revoked_at IS NULL GROUP BY user_id) md JOIN church_memberships cm ON cm.user_id = md.user_id AND cm.status = 'active' JOIN churches c ON c.id = cm.church_id JOIN organizations o ON o.id = c.org_id LEFT JOIN church_branches b ON b.id = cm.branch_id",
      id: "md.user_id",
      created: "md.first_registered_at",
      country:
        "COALESCE(NULLIF(TRIM(b.country), ''), NULLIF(TRIM(c.country), ''), NULLIF(TRIM(o.country), ''), 'Unknown')",
      code: "COALESCE(NULLIF(TRIM(b.country_code), ''), NULLIF(TRIM(c.country_code), ''), NULLIF(TRIM(o.country_code), ''))",
      region:
        "COALESCE(NULLIF(TRIM(b.region), ''), NULLIF(TRIM(c.region), ''), NULLIF(TRIM(o.region), ''), 'Unknown')",
      city: "COALESCE(NULLIF(TRIM(b.city), ''), NULLIF(TRIM(c.city), ''), NULLIF(TRIM(o.city), ''), 'Unknown')",
      where: [],
    },
  };
}

function geographyFilter(source, query) {
  const clauses = [...source.where];
  const params = [];
  for (const [field, value] of [
    ["country", query.country],
    ["region", query.region],
    ["city", query.city],
  ]) {
    if (value) {
      clauses.push(`${source[field]} = ?`);
      params.push(String(value).trim());
    }
  }
  if (query.search) {
    clauses.push(
      `(${source.country} LIKE ? OR ${source.region} LIKE ? OR ${source.city} LIKE ?)`,
    );
    const term = `%${String(query.search).trim()}%`;
    params.push(term, term, term);
  }
  return { clauses, params };
}

async function geographyCounts(source, query, from = null, to = null) {
  const filter = geographyFilter(source, query);
  if (from && to) {
    filter.clauses.push(`${source.created} BETWEEN ? AND ?`);
    filter.params.push(from, to);
  }
  const [rows] = await db().execute(
    `SELECT ${source.country} AS country, ${source.code} AS country_code, COUNT(DISTINCT ${source.id}) AS total FROM ${source.from} WHERE ${filter.clauses.length ? filter.clauses.join(" AND ") : "1 = 1"} GROUP BY ${source.country}, ${source.code} ORDER BY total DESC, country ASC`,
    filter.params,
  );
  return rows.map((row) => ({
    country: String(row.country || "Unknown"),
    country_code: row.country_code || null,
    total: Number(row.total || 0),
  }));
}

function mergeGeographyCounts(sourceRows) {
  const map = new Map();
  for (const [metric, rows] of Object.entries(sourceRows))
    for (const row of rows) {
      const key = row.country || "Unknown";
      const item = map.get(key) || {
        country: key,
        country_code: row.country_code || null,
        organisations: 0,
        churches: 0,
        branches: 0,
        members: 0,
        active_subscriptions: 0,
        activated_mobile_accounts: 0,
      };
      item[metric] = Number(row.total || 0);
      if (!item.country_code && row.country_code)
        item.country_code = row.country_code;
      map.set(key, item);
    }
  return [...map.values()];
}

app.get(
  "/api/admin/platform/analytics/geography",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const period = dashboardPeriod(req.query);
      const mode = ["current_footprint", "new_registrations"].includes(
        String(req.query.mode || "current_footprint"),
      )
        ? String(req.query.mode || "current_footprint")
        : "current_footprint";
      const metric = GEOGRAPHY_METRICS.includes(
        String(req.query.metric || "churches"),
      )
        ? String(req.query.metric || "churches")
        : "churches";
      const page = Math.max(1, Number.parseInt(req.query.page || "1", 10) || 1);
      const pageSize = Math.min(
        100,
        Math.max(5, Number.parseInt(req.query.page_size || "25", 10) || 25),
      );
      const sources = geographySourceDefinitions();
      const sourceEntries = Object.entries(sources);
      const currentRows = Object.fromEntries(
        await Promise.all(
          sourceEntries.map(async ([key, source]) => [
            key,
            await geographyCounts(source, req.query),
          ]),
        ),
      );
      const newRows = Object.fromEntries(
        await Promise.all(
          sourceEntries.map(async ([key, source]) => [
            key,
            await geographyCounts(source, req.query, period.from, period.to),
          ]),
        ),
      );
      const currentCountries = mergeGeographyCounts(currentRows);
      const newCountries = mergeGeographyCounts(newRows);
      const previousRows = await geographyCounts(
        sources[metric],
        req.query,
        period.previous_from,
        period.previous_to,
      );
      const previousByCountry = new Map(
        previousRows.map((row) => [row.country, Number(row.total || 0)]),
      );
      const newByCountry = new Map(
        newCountries.map((row) => [row.country, Number(row[metric] || 0)]),
      );
      const countries = currentCountries.map((row) => {
        const selected =
          mode === "new_registrations"
            ? Number(newByCountry.get(row.country) || 0)
            : Number(row[metric] || 0);
        const previous = Number(previousByCountry.get(row.country) || 0);
        const fresh = Number(newByCountry.get(row.country) || 0);
        return {
          ...row,
          new_registrations: fresh,
          selected_count: selected,
          percentage: 0,
          growth_percentage: previous
            ? Number((((fresh - previous) / previous) * 100).toFixed(1))
            : fresh
              ? null
              : 0,
        };
      });
      for (const row of newCountries)
        if (!countries.some((item) => item.country === row.country))
          countries.push({
            ...row,
            new_registrations: Number(row[metric] || 0),
            selected_count: Number(row[metric] || 0),
            percentage: 0,
            growth_percentage: null,
          });
      countries.sort(
        (left, right) =>
          Number(right.selected_count || 0) -
            Number(left.selected_count || 0) ||
          left.country.localeCompare(right.country),
      );
      const selectedTotal = countries.reduce(
        (sum, row) => sum + Number(row.selected_count || 0),
        0,
      );
      countries.forEach((row) => {
        row.percentage = selectedTotal
          ? Number(
              ((Number(row.selected_count || 0) / selectedTotal) * 100).toFixed(
                1,
              ),
            )
          : 0;
      });
      const trendFilter = geographyFilter(sources[metric], req.query);
      trendFilter.clauses.push(`${sources[metric].created} BETWEEN ? AND ?`);
      trendFilter.params.push(period.from, period.to);
      const trendCreated = `COALESCE(CONVERT_TZ(${sources[metric].created}, '+00:00', ?), ${sources[metric].created})`;
      const trendBucket =
        period.granularity === "hour"
          ? `DATE_FORMAT(${trendCreated}, '%Y-%m-%d %H:00')`
          : period.granularity === "month"
            ? `DATE_FORMAT(${trendCreated}, '%Y-%m-01')`
            : period.granularity === "week"
              ? `DATE_FORMAT(DATE_SUB(DATE(${trendCreated}), INTERVAL WEEKDAY(DATE(${trendCreated})) DAY), '%Y-%m-%d')`
              : `DATE_FORMAT(${trendCreated}, '%Y-%m-%d')`;
      const [trendRows] = await db().execute(
        `SELECT ${trendBucket} AS bucket, COUNT(DISTINCT ${sources[metric].id}) AS total FROM ${sources[metric].from} WHERE ${trendFilter.clauses.join(" AND ")} GROUP BY bucket ORDER BY bucket ASC`,
        [period.timezone, ...trendFilter.params],
      );
      const growthTrend = completeTimeline(period, trendRows);
      const branchSource = sources.branches;
      const branchFilter = geographyFilter(branchSource, req.query);
      const branchWhere = branchFilter.clauses.length
        ? `WHERE ${branchFilter.clauses.join(" AND ")}`
        : "";
      const [locations] = await db().execute(
        `SELECT ${branchSource.country} AS country, ${branchSource.code} AS country_code, ${branchSource.region} AS region, ${branchSource.city} AS city, COUNT(DISTINCT c.id) AS churches, COUNT(DISTINCT b.id) AS branches, COUNT(DISTINCT CASE WHEN b.latitude IS NOT NULL AND b.longitude IS NOT NULL THEN b.id END) AS geocoded_branches FROM ${branchSource.from} ${branchWhere} GROUP BY ${branchSource.country}, ${branchSource.code}, ${branchSource.region}, ${branchSource.city} ORDER BY branches DESC, country ASC, region ASC, city ASC LIMIT 500`,
        branchFilter.params,
      );
      const [filterRows] = await db().execute(
        `SELECT DISTINCT ${branchSource.country} AS country, ${branchSource.region} AS region, ${branchSource.city} AS city FROM ${branchSource.from} ORDER BY country ASC, region ASC, city ASC`,
        [],
      );
      const [branchSummaryRows] = await db().execute(
        "SELECT COUNT(*) AS branches, COUNT(DISTINCT church_id) AS churches, SUM(latitude IS NOT NULL AND longitude IS NOT NULL) AS geocoded_branches, SUM(latitude IS NULL OR longitude IS NULL) AS missing_coordinates, SUM(discoverable = 1 AND is_active = 1) AS discoverable_active_branches FROM church_branches",
      );
      const branchSummary = branchSummaryRows[0] || {};
      const totalPages = Math.max(1, Math.ceil(countries.length / pageSize));
      const pagedCountries = countries.slice(
        (page - 1) * pageSize,
        page * pageSize,
      );
      if (String(req.query.format || "").toLowerCase() === "csv") {
        const headers = [
          "country",
          "country_code",
          "organisations",
          "churches",
          "branches",
          "members",
          "activated_mobile_accounts",
          "active_subscriptions",
          "new_registrations",
          "growth_percentage",
          "percentage",
        ];
        const csv = [
          headers.join(","),
          ...countries.map((row) =>
            headers
              .map((key) => `"${String(row[key] ?? "").replaceAll('"', '""')}"`)
              .join(","),
          ),
        ].join("\n");
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="shema-geographical-analytics.csv"',
        );
        return res.send(csv);
      }
      const total = currentCountries.length;
      const currentTotals = currentCountries.reduce(
        (acc, row) => {
          for (const key of GEOGRAPHY_METRICS)
            acc[key] += Number(row[key] || 0);
          return acc;
        },
        Object.fromEntries(GEOGRAPHY_METRICS.map((key) => [key, 0])),
      );
      const newTotals = newCountries.reduce(
        (acc, row) => {
          for (const key of GEOGRAPHY_METRICS)
            acc[key] += Number(row[key] || 0);
          return acc;
        },
        Object.fromEntries(GEOGRAPHY_METRICS.map((key) => [key, 0])),
      );
      res.json({
        success: true,
        data: {
          period,
          mode,
          metric,
          metric_label: metric.replaceAll("_", " "),
          summary: {
            represented_countries: currentCountries.filter(
              (row) => row.country !== "Unknown",
            ).length,
            total_countries_with_unknown: total,
            registered_organisations: currentTotals.organisations,
            registered_churches: currentTotals.churches,
            registered_branches: currentTotals.branches,
            registered_members: currentTotals.members,
            active_subscriptions: currentTotals.active_subscriptions,
            activated_mobile_accounts: currentTotals.activated_mobile_accounts,
            unknown_location:
              currentCountries.find((row) => row.country === "Unknown") || null,
            selected_total: selectedTotal,
            new_registrations: newTotals[metric],
            churches: Number(branchSummary.churches || 0),
            branches: Number(branchSummary.branches || 0),
            geocoded_branches: Number(branchSummary.geocoded_branches || 0),
            missing_coordinates: Number(branchSummary.missing_coordinates || 0),
            discoverable_active_branches: Number(
              branchSummary.discoverable_active_branches || 0,
            ),
          },
          top_countries: countries.slice(0, 5),
          countries: pagedCountries,
          growth_trend: growthTrend,
          pagination: {
            page,
            page_size: pageSize,
            total: countries.length,
            total_pages: totalPages,
          },
          filters: filterRows,
          locations,
        },
        error: null,
      });
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_GEOGRAPHY_ANALYTICS_FAILED",
        });
    }
  },
);

app.get(
  "/api/admin/platform/analytics/resources",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const period = dashboardPeriod(req.query);
      const [mediaRows] = await db().execute(
        "SELECT media_type, COUNT(*) AS media_count, COALESCE(SUM(file_size_bytes), 0) AS bytes, COALESCE(SUM(duration_seconds), 0) AS duration_seconds FROM sermon_media WHERE created_at BETWEEN ? AND ? GROUP BY media_type ORDER BY bytes DESC",
        [period.from, period.to],
      );
      const [jobRows] = await db().execute(
        "SELECT job_type, status, COUNT(*) AS total FROM sermon_processing_jobs WHERE created_at BETWEEN ? AND ? GROUP BY job_type, status ORDER BY job_type ASC, status ASC",
        [period.from, period.to],
      );
      const [topChurchRows] = await db().execute(
        "SELECT c.id AS church_id, c.name AS church_name, COUNT(sm.id) AS media_count, COALESCE(SUM(sm.file_size_bytes), 0) AS bytes, COALESCE(SUM(sm.duration_seconds), 0) AS duration_seconds FROM sermon_media sm JOIN churches c ON c.id = sm.church_id WHERE sm.created_at BETWEEN ? AND ? GROUP BY c.id, c.name ORDER BY bytes DESC, media_count DESC LIMIT 10",
        [period.from, period.to],
      );
      const [counterRows] = await db().execute(
        "SELECT metric_key, COUNT(DISTINCT church_id) AS churches, COALESCE(SUM(used_value), 0) AS used_value FROM church_usage_counters WHERE period_start <= DATE(?) AND period_end >= DATE(?) GROUP BY metric_key ORDER BY metric_key ASC",
        [period.to, period.from],
      );
      const totals = mediaRows.reduce(
        (acc, row) => ({
          media_count: acc.media_count + Number(row.media_count || 0),
          bytes: acc.bytes + Number(row.bytes || 0),
          duration_seconds:
            acc.duration_seconds + Number(row.duration_seconds || 0),
        }),
        { media_count: 0, bytes: 0, duration_seconds: 0 },
      );
      res.json({
        success: true,
        data: {
          period,
          summary: totals,
          media_by_type: mediaRows,
          processing_jobs: jobRows,
          top_churches: topChurchRows,
          usage_counters: counterRows,
          bandwidth: {
            available: false,
            reason:
              "Bandwidth and egress telemetry is not stored by the current MySQL application.",
          },
        },
        error: null,
      });
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_RESOURCE_ANALYTICS_FAILED",
        });
    }
  },
);

app.get(
  "/api/admin/platform/analytics/modules",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const period = dashboardPeriod(req.query);
      const range = [period.from, period.to];
      const [
        members,
        events,
        attendance,
        discipleship,
        care,
        giving,
        finance,
        requests,
        notifications,
        operations,
        sermons,
        media,
        mobile,
      ] = await Promise.all([
        db().execute(
          "SELECT COUNT(*) AS records, COUNT(DISTINCT church_id) AS active_churches FROM church_members WHERE created_at BETWEEN ? AND ?",
          range,
        ),
        db().execute(
          "SELECT COUNT(*) AS records, COUNT(DISTINCT church_id) AS active_churches FROM church_events WHERE created_at BETWEEN ? AND ?",
          range,
        ),
        db().execute(
          "SELECT COUNT(*) AS records, COUNT(DISTINCT s.church_id) AS active_churches FROM attendance_entries ae JOIN attendance_sessions s ON s.id = ae.session_id WHERE ae.created_at BETWEEN ? AND ?",
          range,
        ),
        db().execute(
          "SELECT COUNT(*) AS records, COUNT(DISTINCT dt.church_id) AS active_churches FROM discipleship_enrollments de JOIN discipleship_tracks dt ON dt.id = de.track_id WHERE de.created_at BETWEEN ? AND ?",
          range,
        ),
        db().execute(
          "SELECT COUNT(*) AS records, COUNT(DISTINCT church_id) AS active_churches FROM pastoral_care_cases WHERE created_at BETWEEN ? AND ?",
          range,
        ),
        db().execute(
          "SELECT COUNT(*) AS records, COUNT(DISTINCT church_id) AS active_churches FROM giving_records WHERE created_at BETWEEN ? AND ?",
          range,
        ),
        db().execute(
          "SELECT COUNT(*) AS records, COUNT(DISTINCT church_id) AS active_churches FROM finance_transactions WHERE created_at BETWEEN ? AND ?",
          range,
        ),
        db().execute(
          "SELECT COUNT(*) AS records, COUNT(DISTINCT church_id) AS active_churches FROM member_requests WHERE created_at BETWEEN ? AND ?",
          range,
        ),
        db().execute(
          "SELECT COUNT(*) AS records, COUNT(DISTINCT church_id) AS active_churches FROM notifications WHERE church_id IS NOT NULL AND created_at BETWEEN ? AND ?",
          range,
        ),
        db().execute(
          "SELECT (SELECT COUNT(*) FROM church_facilities WHERE created_at BETWEEN ? AND ?) + (SELECT COUNT(*) FROM church_assets WHERE created_at BETWEEN ? AND ?) AS records, (SELECT COUNT(DISTINCT church_id) FROM church_facilities WHERE created_at BETWEEN ? AND ?) AS active_churches",
          [
            period.from,
            period.to,
            period.from,
            period.to,
            period.from,
            period.to,
          ],
        ),
        db().execute(
          "SELECT COUNT(*) AS records, COUNT(DISTINCT church_id) AS active_churches FROM sermons WHERE created_at BETWEEN ? AND ?",
          range,
        ),
        db().execute(
          "SELECT COUNT(*) AS records, COUNT(DISTINCT church_id) AS active_churches FROM sermon_media WHERE created_at BETWEEN ? AND ?",
          range,
        ),
        db().execute(
          "SELECT COUNT(*) AS records, COUNT(DISTINCT cm.church_id) AS active_churches FROM mobile_devices md JOIN church_memberships cm ON cm.user_id = md.user_id AND cm.status = 'active' WHERE md.revoked_at IS NULL AND md.created_at BETWEEN ? AND ?",
          range,
        ),
      ]);
      const value = (result) => ({
        records: Number(result[0]?.[0]?.records || 0),
        active_churches: Number(result[0]?.[0]?.active_churches || 0),
      });
      const modules = [
        [
          "Members",
          "members",
          value(members),
          "church_members records created in the selected period",
        ],
        [
          "Events",
          "events",
          value(events),
          "church_events records created in the selected period",
        ],
        [
          "Attendance",
          "attendance",
          value(attendance),
          "attendance entries recorded in the selected period",
        ],
        [
          "Discipleship",
          "discipleship",
          value(discipleship),
          "track enrolments created in the selected period",
        ],
        [
          "Pastoral care",
          "care",
          value(care),
          "care cases opened in the selected period",
        ],
        [
          "Giving",
          "giving",
          value(giving),
          "giving records created in the selected period",
        ],
        [
          "Finance",
          "finance",
          value(finance),
          "finance transactions created in the selected period",
        ],
        [
          "Requests",
          "requests",
          value(requests),
          "member requests created in the selected period",
        ],
        [
          "Notifications",
          "notifications",
          value(notifications),
          "church notifications created in the selected period",
        ],
        [
          "Operations",
          "operations",
          value(operations),
          "facilities and assets created in the selected period",
        ],
        [
          "Sermon studio",
          "sermon_studio",
          value(sermons),
          "sermons created in the selected period",
        ],
        [
          "Sermon media",
          "sermon_media",
          value(media),
          "sermon media records created in the selected period",
        ],
        [
          "Mobile",
          "mobile",
          value(mobile),
          "mobile device registrations created in the selected period",
        ],
        [
          "Bible Voice / desktop",
          "bible_voice",
          { records: 0, active_churches: 0 },
          "No operator or desktop telemetry is stored by the current application",
        ],
      ].map(([name, code, activity, criteria]) => ({
        name,
        code,
        ...activity,
        criteria,
        entitlement: "unavailable",
        activity_available: code !== "bible_voice",
      }));
      res.json({
        success: true,
        data: {
          period,
          entitlement_available: false,
          entitlement_reason:
            "The current schema has roles and subscription plans, but no authoritative per-church feature-entitlement telemetry table.",
          modules,
        },
        error: null,
      });
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_MODULE_ANALYTICS_FAILED",
        });
    }
  },
);

app.get(
  "/api/admin/platform/analytics/desktop",
  requireAuth,
  requireSuperAdmin,
  async (_req, res) => {
    res.json({
      success: true,
      data: {
        available: false,
        reason:
          "Desktop installation, version, crash and active-use telemetry has not been implemented. The offline desktop does not send usage data by design.",
        requirements: [
          "Optional opt-in installation registration",
          "Version and platform reporting",
          "Privacy notice and retention policy",
          "Crash diagnostics that exclude sermon content and credentials",
        ],
      },
      error: null,
    });
  },
);

function adminPagination(query) {
  const page = Math.max(1, Number.parseInt(query.page || "1", 10) || 1);
  const pageSize = Math.min(
    100,
    Math.max(1, Number.parseInt(query.page_size || "25", 10) || 25),
  );
  return { page, pageSize, offset: (page - 1) * pageSize };
}

const DEFAULT_REPORTING_TIMEZONE =
  process.env.SHEMA_REPORTING_TIMEZONE || "Africa/Lagos";

function validReportingTimezone(value) {
  const candidate = String(value || DEFAULT_REPORTING_TIMEZONE);
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate }).format();
    return candidate;
  } catch {
    return DEFAULT_REPORTING_TIMEZONE;
  }
}

function zonedParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const result = Object.fromEntries(
    parts
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  );
  return {
    year: result.year,
    month: result.month,
    day: result.day,
    hour: result.hour || 0,
    minute: result.minute || 0,
    second: result.second || 0,
  };
}

function timezoneOffsetMinutes(date, timeZone) {
  const local = zonedParts(date, timeZone);
  const localAsUtc = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second,
  );
  return Math.round((localAsUtc - date.getTime()) / 60000);
}

function localCalendarDate(parts) {
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
}
function calendarParts(date) {
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}
function addCalendarDays(date, amount) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + amount);
  return next;
}
function addCalendarMonths(date, amount) {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + amount);
  return next;
}

function zonedDateToUtc(localDate, timeZone, endOfDay = false) {
  const parts = calendarParts(localDate);
  const guess = new Date(
    Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      endOfDay ? 23 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 59 : 0,
    ),
  );
  const offset = timezoneOffsetMinutes(guess, timeZone);
  return new Date(guess.getTime() - offset * 60000);
}

function sqlDate(value) {
  return value.toISOString().slice(0, 19).replace("T", " ");
}

function dashboardPeriod(query = {}) {
  const timezone = validReportingTimezone(query.timezone);
  const aliases = {
    "7d": "last_week",
    "30d": "last_month",
    "90d": "last_2_months",
    custom: "custom",
  };
  const requested = String(
    query.period || query.range || "this_month",
  ).toLowerCase();
  const range = aliases[requested] || requested;
  const now = new Date();
  const nowLocal = localCalendarDate(zonedParts(now, timezone));
  const todayStart = zonedDateToUtc(nowLocal, timezone);
  let startLocal = nowLocal;
  let endLocal = nowLocal;
  let end = now;
  if (range === "today") {
    startLocal = nowLocal;
    end = now;
  } else if (range === "yesterday") {
    startLocal = addCalendarDays(nowLocal, -1);
    endLocal = startLocal;
    end = zonedDateToUtc(endLocal, timezone, true);
  } else if (range === "last_7_days") {
    startLocal = addCalendarDays(nowLocal, -6);
    end = now;
  } else if (
    range === "this_week" ||
    range === "last_week" ||
    range === "last_2_weeks"
  ) {
    const mondayOffset = (nowLocal.getUTCDay() + 6) % 7;
    const currentMonday = addCalendarDays(nowLocal, -mondayOffset);
    if (range === "this_week") {
      startLocal = currentMonday;
      end = now;
    } else {
      const weeks = range === "last_2_weeks" ? 2 : 1;
      startLocal = addCalendarDays(currentMonday, -7 * weeks);
      endLocal = addCalendarDays(currentMonday, -1);
      end = zonedDateToUtc(endLocal, timezone, true);
    }
  } else if (range === "this_month") {
    startLocal = new Date(
      Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), 1),
    );
    endLocal = nowLocal;
    end = now;
  } else if (
    range === "last_month" ||
    range === "last_2_months" ||
    range === "last_6_months"
  ) {
    const currentMonth = new Date(
      Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), 1),
    );
    const months =
      range === "last_month" ? 1 : range === "last_2_months" ? 2 : 6;
    startLocal = addCalendarMonths(currentMonth, -months);
    endLocal = addCalendarDays(currentMonth, -1);
    end = zonedDateToUtc(endLocal, timezone, true);
  } else if (range === "this_year") {
    startLocal = new Date(Date.UTC(nowLocal.getUTCFullYear(), 0, 1));
    end = now;
  } else if (range === "last_year") {
    startLocal = new Date(Date.UTC(nowLocal.getUTCFullYear() - 1, 0, 1));
    endLocal = new Date(Date.UTC(nowLocal.getUTCFullYear() - 1, 11, 31));
    end = zonedDateToUtc(endLocal, timezone, true);
  } else if (range === "all_time") {
    startLocal = new Date(Date.UTC(2000, 0, 1));
    end = now;
  } else if (
    (range === "custom" && query.startDate && query.endDate) ||
    (range === "custom" && query.from && query.to)
  ) {
    const startValue = query.startDate || query.from;
    const endValue = query.endDate || query.to;
    const parsedStart = new Date(
      `${String(startValue).slice(0, 10)}T00:00:00Z`,
    );
    const parsedEnd = new Date(`${String(endValue).slice(0, 10)}T00:00:00Z`);
    if (
      !Number.isNaN(parsedStart.getTime()) &&
      !Number.isNaN(parsedEnd.getTime()) &&
      parsedStart <= parsedEnd
    ) {
      startLocal = parsedStart;
      endLocal = parsedEnd;
      end = zonedDateToUtc(endLocal, timezone, true);
    } else {
      startLocal = addCalendarMonths(
        new Date(
          Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), 1),
        ),
        -6,
      );
      endLocal = addCalendarDays(
        new Date(
          Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), 1),
        ),
        -1,
      );
      end = zonedDateToUtc(endLocal, timezone, true);
    }
  } else {
    startLocal = addCalendarMonths(
      new Date(Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), 1)),
      -6,
    );
    endLocal = addCalendarDays(
      new Date(Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), 1)),
      -1,
    );
    end = zonedDateToUtc(endLocal, timezone, true);
  }
  const start = zonedDateToUtc(startLocal, timezone);
  const spanDays = Math.max(
    1,
    (end.getTime() - start.getTime() + 1) / 86400000,
  );
  const previousEnd = new Date(start.getTime() - 1000);
  const previousStart = new Date(
    previousEnd.getTime() - (end.getTime() - start.getTime()),
  );
  let granularity = "month";
  if (range === "today" || range === "yesterday") granularity = "hour";
  else if (
    range === "this_week" ||
    range === "last_week" ||
    range === "last_2_weeks" ||
    range === "last_7_days" ||
    spanDays <= 21
  )
    granularity = "day";
  else if (
    range === "last_month" ||
    range === "last_2_months" ||
    range === "last_year" ||
    spanDays <= 120
  )
    granularity = "week";
  const aggregation =
    granularity === "hour"
      ? "hourly"
      : granularity === "day"
        ? "daily"
        : granularity === "week"
          ? "weekly"
          : "monthly";
  const displayRange = ["7d", "30d", "90d", "this_month", "this_week"].includes(
    requested,
  )
    ? requested
    : [
          "today",
          "yesterday",
          "this_week",
          "last_week",
          "last_2_weeks",
          "last_7_days",
          "last_month",
          "last_2_months",
          "last_6_months",
          "this_month",
          "this_year",
          "last_year",
          "all_time",
          "custom",
        ].includes(range)
      ? range
      : "this_month";
  return {
    range: displayRange,
    period: range,
    timezone,
    start,
    end,
    previousStart,
    previousEnd,
    from: sqlDate(start),
    to: sqlDate(end),
    previous_from: sqlDate(previousStart),
    previous_to: sqlDate(previousEnd),
    granularity,
    aggregation_interval: aggregation,
    start_date: calendarParts(startLocal),
    end_date: calendarParts(endLocal),
    timezone_offset_minutes: timezoneOffsetMinutes(now, timezone),
  };
}

function timelineKey(date, period) {
  const local = zonedParts(date, period.timezone);
  if (period.granularity === "hour")
    return `${local.year}-${String(local.month).padStart(2, "0")}-${String(local.day).padStart(2, "0")} ${String(local.hour).padStart(2, "0")}:00`;
  if (period.granularity === "month")
    return `${local.year}-${String(local.month).padStart(2, "0")}-01`;
  if (period.granularity === "week") {
    const day = new Date(Date.UTC(local.year, local.month - 1, local.day));
    const monday = addCalendarDays(day, -((day.getUTCDay() + 6) % 7));
    const parts = calendarParts(monday);
    return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
  }
  return `${local.year}-${String(local.month).padStart(2, "0")}-${String(local.day).padStart(2, "0")}`;
}

function timelineLabel(date, period) {
  const options =
    period.granularity === "hour"
      ? { hour: "numeric", hour12: true }
      : period.granularity === "month"
        ? { month: "short", year: "numeric" }
        : period.granularity === "week"
          ? { month: "short", day: "numeric", year: "numeric" }
          : {
              weekday: "short",
              month: "short",
              day: "numeric",
              year: "numeric",
            };
  return new Intl.DateTimeFormat("en-US", {
    ...options,
    timeZone: period.timezone,
  }).format(date);
}

function completeTimeline(period, rows = []) {
  const byBucket = new Map(
    rows.map((row) => [String(row.bucket), Number(row.total || 0)]),
  );
  const items = [];
  let cursor = new Date(period.start);
  const now = new Date();
  const end = new Date(period.end);
  while (cursor <= end && items.length < 1000) {
    const key = timelineKey(cursor, period);
    const future = cursor > now;
    items.push({
      bucket: key,
      label: timelineLabel(cursor, period),
      total: future ? null : byBucket.get(key) || 0,
      is_future: future,
    });
    if (period.granularity === "hour")
      cursor = new Date(cursor.getTime() + 3600000);
    else if (period.granularity === "day")
      cursor = new Date(cursor.getTime() + 86400000);
    else if (period.granularity === "week")
      cursor = new Date(cursor.getTime() + 7 * 86400000);
    else cursor = addCalendarMonths(cursor, 1);
  }
  return items;
}

function humanPlatformAction(action) {
  const labels = {
    "administrator.created": "Administrator account created",
    "workspace.entered": "Workspace accessed",
    "workspace.exited": "Workspace exited",
    "organisation.created": "Organisation registered",
    "organisation.updated": "Organisation profile updated",
    "church.created": "New church registered",
    "church.updated": "Church profile updated",
    "church.subscription.trial_assigned": "Trial subscription assigned",
    "branch.created": "New branch registered",
    "branch.updated": "Branch profile updated",
  };
  return (
    labels[action] ||
    String(action || "Platform activity")
      .replaceAll(".", " ")
      .replaceAll("_", " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
  );
}

function slugify(value) {
  return (
    String(value || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 180) || `tenant-${Date.now()}`
  );
}

async function uniqueSlug(table, value, ignoreId = null) {
  const base = slugify(value);
  for (let index = 0; index < 100; index += 1) {
    const candidate = index ? `${base}-${index + 1}` : base;
    const [rows] = await db().execute(
      `SELECT id FROM ${table} WHERE slug = ? LIMIT 1`,
      [candidate],
    );
    if (!rows[0] || rows[0].id === ignoreId) return candidate;
  }
  return `${base}-${randomUUID().slice(0, 8)}`;
}

function tenantStatus(value, fallback = "active") {
  return ["active", "suspended", "inactive", "draft"].includes(
    String(value || "").toLowerCase(),
  )
    ? String(value).toLowerCase()
    : fallback;
}

function coordinate(value, name) {
  if (value === undefined || value === null || value === "") return null;
  const number = Number(value);
  if (
    !Number.isFinite(number) ||
    (name === "latitude" && (number < -90 || number > 90)) ||
    (name === "longitude" && (number < -180 || number > 180))
  )
    throw Object.assign(new Error(`Invalid ${name}`), {
      status: 400,
      code: "VALIDATION_ERROR",
    });
  return number;
}

app.get(
  "/api/admin/platform/organisation-options",
  requireAuth,
  requireSuperAdmin,
  async (_req, res) => {
    try {
      const [rows] = await db().execute(
        "SELECT id, name, slug, organization_type, country, billing_currency, platform_status FROM organizations WHERE platform_status <> 'suspended' ORDER BY name ASC",
      );
      res.json({ success: true, data: rows, error: null });
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_ORGANISATION_OPTIONS_FAILED",
        });
    }
  },
);

app.get(
  "/api/admin/platform/billing-currencies",
  requireAuth,
  requireSuperAdmin,
  async (_req, res) => {
    res.json({
      success: true,
      data: BILLING_CURRENCIES.map(([code, name]) => ({ code, name })),
      error: null,
    });
  },
);

app.get(
  "/api/admin/platform/subscription-plans",
  requireAuth,
  requireSuperAdmin,
  async (_req, res) => {
    try {
      const [rows] = await db().execute(
        "SELECT id, code, name, description, price_minor, currency, billing_interval, limits_json FROM subscription_plans WHERE is_active = 1 ORDER BY price_minor ASC, name ASC",
      );
      res.json({ success: true, data: rows, error: null });
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_SUBSCRIPTION_PLANS_FAILED",
        });
    }
  },
);

app.post(
  "/api/admin/platform/organisations",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const name = String(req.body.name || "").trim();
      if (!name)
        return res
          .status(400)
          .json({
            success: false,
            error: "Organisation name is required",
            code: "VALIDATION_ERROR",
          });
      const id = newId();
      const slug = await uniqueSlug("organizations", req.body.slug || name);
      const fields = [
        id,
        name,
        slug,
        req.body.logo_url || null,
        req.body.organization_type || req.body.type || "church",
        req.body.description || null,
        req.body.country || null,
        req.body.region || null,
        req.body.city || null,
        req.body.address || null,
        req.body.contact_email || null,
        req.body.phone || null,
        req.body.website_url || null,
        req.body.primary_contact_name || null,
        req.body.primary_contact_email || null,
        req.body.primary_contact_phone || null,
        billingCurrency(req.body.billing_currency),
        tenantStatus(req.body.platform_status),
      ];
      await db().execute(
        `INSERT INTO organizations (id, name, slug, logo_url, organization_type, description, country, region, city, address, contact_email, phone, website_url, primary_contact_name, primary_contact_email, primary_contact_phone, billing_currency, platform_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        fields,
      );
      await writePlatformAudit(req, {
        action: "organisation.created",
        entityType: "organizations",
        entityId: id,
        metadata: { name, slug },
      });
      const [rows] = await db().execute(
        "SELECT * FROM organizations WHERE id = ?",
        [id],
      );
      res.status(201).json({ success: true, data: rows[0], error: null });
    } catch (error) {
      res
        .status(error.code === "ER_DUP_ENTRY" ? 409 : error.status || 400)
        .json({
          success: false,
          error: error.message,
          code: error.code || "PLATFORM_ORGANISATION_CREATE_FAILED",
        });
    }
  },
);

app.put(
  "/api/admin/platform/organisations/:organisationId",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const id = req.params.organisationId;
      const [existing] = await db().execute(
        "SELECT id, name, slug FROM organizations WHERE id = ? LIMIT 1",
        [id],
      );
      if (!existing[0])
        return res
          .status(404)
          .json({
            success: false,
            error: "Organisation not found",
            code: "RESOURCE_NOT_FOUND",
          });
      const name = String(req.body.name || "").trim();
      if (!name)
        return res
          .status(400)
          .json({
            success: false,
            error: "Organisation name is required",
            code: "VALIDATION_ERROR",
          });
      const slug = await uniqueSlug("organizations", req.body.slug || name, id);
      await db().execute(
        `UPDATE organizations SET name = ?, slug = ?, logo_url = ?, organization_type = ?, description = ?, country = ?, region = ?, city = ?, address = ?, contact_email = ?, phone = ?, website_url = ?, primary_contact_name = ?, primary_contact_email = ?, primary_contact_phone = ?, billing_currency = ?, platform_status = ? WHERE id = ?`,
        [
          name,
          slug,
          req.body.logo_url || null,
          req.body.organization_type || req.body.type || "church",
          req.body.description || null,
          req.body.country || null,
          req.body.region || null,
          req.body.city || null,
          req.body.address || null,
          req.body.contact_email || null,
          req.body.phone || null,
          req.body.website_url || null,
          req.body.primary_contact_name || null,
          req.body.primary_contact_email || null,
          req.body.primary_contact_phone || null,
          billingCurrency(req.body.billing_currency),
          tenantStatus(req.body.platform_status),
          id,
        ],
      );
      await writePlatformAudit(req, {
        action: "organisation.updated",
        entityType: "organizations",
        entityId: id,
        metadata: { name, slug },
      });
      const [rows] = await db().execute(
        "SELECT * FROM organizations WHERE id = ?",
        [id],
      );
      res.json({ success: true, data: rows[0], error: null });
    } catch (error) {
      res
        .status(error.code === "ER_DUP_ENTRY" ? 409 : error.status || 400)
        .json({
          success: false,
          error: error.message,
          code: error.code || "PLATFORM_ORGANISATION_UPDATE_FAILED",
        });
    }
  },
);

app.patch(
  "/api/admin/platform/organisations/:organisationId/status",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const status = tenantStatus(req.body.status, "active");
      const [result] = await db().execute(
        "UPDATE organizations SET platform_status = ?, suspended_at = ?, suspended_by = ? WHERE id = ?",
        [
          status,
          status === "suspended" ? new Date() : null,
          status === "suspended" ? req.user.id : null,
          req.params.organisationId,
        ],
      );
      if (!result.affectedRows)
        return res
          .status(404)
          .json({
            success: false,
            error: "Organisation not found",
            code: "RESOURCE_NOT_FOUND",
          });
      await writePlatformAudit(req, {
        action: `organisation.${status === "suspended" ? "suspended" : "reactivated"}`,
        entityType: "organizations",
        entityId: req.params.organisationId,
        metadata: { status },
      });
      res.json({ success: true, data: { status }, error: null });
    } catch (error) {
      res
        .status(error.status || 400)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_ORGANISATION_STATUS_FAILED",
        });
    }
  },
);

app.get(
  "/api/admin/platform/organisations/:organisationId",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const id = req.params.organisationId;
      const [organisationRows] = await db().execute(
        "SELECT * FROM organizations WHERE id = ? LIMIT 1",
        [id],
      );
      if (!organisationRows[0])
        return res
          .status(404)
          .json({
            success: false,
            error: "Organisation not found",
            code: "RESOURCE_NOT_FOUND",
          });
      const [churches] = await db().execute(
        `SELECT c.id, c.name, c.slug, c.logo_url, c.platform_status, c.created_at, COUNT(DISTINCT b.id) AS branch_count, COUNT(DISTINCT CASE WHEN m.status = 'active' THEN m.id END) AS active_member_count FROM churches c LEFT JOIN church_branches b ON b.church_id = c.id LEFT JOIN church_members m ON m.church_id = c.id WHERE c.org_id = ? GROUP BY c.id ORDER BY c.name`,
        [id],
      );
      const [branches] = await db().execute(
        `SELECT b.*, c.name AS church_name, (SELECT COUNT(*) FROM church_memberships cm WHERE cm.branch_id = b.id AND cm.status = 'active') AS active_member_count FROM church_branches b JOIN churches c ON c.id = b.church_id WHERE c.org_id = ? ORDER BY c.name, b.name`,
        [id],
      );
      const [administrators] = await db().execute(
        "SELECT u.id, u.email, u.account_status, p.full_name, p.role, p.church_id, c.name AS church_name FROM users u JOIN profiles p ON p.id = u.id LEFT JOIN churches c ON c.id = p.church_id WHERE p.org_id = ? AND p.role <> 'church_member' ORDER BY p.full_name, u.email",
        [id],
      );
      const [subscriptions] = await db().execute(
        "SELECT cs.*, c.name AS church_name, sp.name AS plan_name, sp.code AS plan_code FROM church_subscriptions cs JOIN churches c ON c.id = cs.church_id LEFT JOIN subscription_plans sp ON sp.id = cs.plan_id WHERE c.org_id = ? ORDER BY cs.created_at DESC",
        [id],
      );
      const [stats] = await db().execute(
        `SELECT (SELECT COUNT(*) FROM churches WHERE org_id = ?) AS churches, (SELECT COUNT(*) FROM church_branches b JOIN churches c ON c.id = b.church_id WHERE c.org_id = ?) AS branches, (SELECT COUNT(*) FROM church_members m JOIN churches c ON c.id = m.church_id WHERE c.org_id = ?) AS members, (SELECT COUNT(*) FROM profiles p WHERE p.org_id = ? AND p.role <> 'church_member') AS administrators`,
        [id, id, id, id],
      );
      const [activity] = await db().execute(
        "SELECT pal.*, u.email AS actor_email, COALESCE(p.full_name, u.email) AS actor_name FROM platform_activity_logs pal LEFT JOIN users u ON u.id = pal.actor_id LEFT JOIN profiles p ON p.id = pal.actor_id WHERE pal.entity_id = ? OR pal.metadata_json LIKE ? ORDER BY pal.created_at DESC LIMIT 50",
        [id, `%${id}%`],
      );
      res.json({
        success: true,
        data: {
          organisation: organisationRows[0],
          churches,
          branches,
          administrators,
          subscriptions,
          stats: stats[0],
          activity,
        },
        error: null,
      });
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_ORGANISATION_DETAIL_FAILED",
        });
    }
  },
);

const PLATFORM_ORGANISATION_TABS = new Set([
  "overview",
  "churches",
  "branches",
  "members",
  "administrators",
  "subscriptions",
  "usage",
  "activity",
  "settings",
]);

app.get(
  "/api/admin/platform/organisations/:organisationId/tabs/:tab",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const organisationId = req.params.organisationId;
      const tab = String(req.params.tab || "").toLowerCase();
      if (!PLATFORM_ORGANISATION_TABS.has(tab))
        return res
          .status(404)
          .json({
            success: false,
            error: "Organisation section not found",
            code: "RESOURCE_NOT_FOUND",
          });
      const [organisationRows] = await db().execute(
        "SELECT * FROM organizations WHERE id = ? LIMIT 1",
        [organisationId],
      );
      if (!organisationRows[0])
        return res
          .status(404)
          .json({
            success: false,
            error: "Organisation not found",
            code: "RESOURCE_NOT_FOUND",
          });
      const { page, pageSize, offset } = adminPagination(req.query);
      const q = String(req.query.q || "").trim();
      const branchId = String(req.query.branch_id || "").trim();
      const status = String(req.query.status || "").trim();
      const result = { tab, page, page_size: pageSize, total: 0, items: [] };
      const send = () =>
        res.json({
          success: true,
          data: { organisation: organisationRows[0], ...result },
          error: null,
        });

      if (tab === "overview" || tab === "settings") {
        const [stats] = await db().execute(
          `
        SELECT
          (SELECT COUNT(*) FROM churches WHERE org_id = ?) AS churches,
          (SELECT COUNT(*) FROM churches WHERE org_id = ? AND platform_status = 'active') AS active_churches,
          (SELECT COUNT(*) FROM church_branches b JOIN churches c ON c.id = b.church_id WHERE c.org_id = ?) AS branches,
          (SELECT COUNT(*) FROM church_members m JOIN churches c ON c.id = m.church_id WHERE c.org_id = ?) AS members,
          (SELECT COUNT(*) FROM church_members m JOIN churches c ON c.id = m.church_id WHERE c.org_id = ? AND m.status = 'active') AS active_members,
          (SELECT COUNT(*) FROM profiles p WHERE p.org_id = ? AND p.role <> 'church_member') AS administrators,
          (SELECT COUNT(*) FROM church_subscriptions s JOIN churches c ON c.id = s.church_id WHERE c.org_id = ?) AS subscriptions,
          (SELECT COUNT(*) FROM sermons s JOIN churches c ON c.id = s.church_id WHERE c.org_id = ?) AS sermons,
          (SELECT COUNT(*) FROM church_events e JOIN churches c ON c.id = e.church_id WHERE c.org_id = ?) AS events`,
          Array(9).fill(organisationId),
        );
        result.stats = stats[0] || {};
        return send();
      }
      if (tab === "churches") {
        const where = ["c.org_id = ?"];
        const params = [organisationId];
        if (q) {
          where.push("(c.name LIKE ? OR c.slug LIKE ?)");
          params.push(`%${q}%`, `%${q}%`);
        }
        if (status) {
          where.push("c.platform_status = ?");
          params.push(status);
        }
        const [rows] = await db().execute(
          `SELECT c.id, c.name, c.slug, c.logo_url, c.platform_status, c.country, c.region, c.city, c.billing_currency, c.created_at,
        (SELECT COUNT(*) FROM church_branches b WHERE b.church_id = c.id) AS branch_count,
        (SELECT COUNT(*) FROM church_members m WHERE m.church_id = c.id AND m.status = 'active') AS active_member_count,
        (SELECT COUNT(*) FROM profiles p WHERE p.church_id = c.id AND p.role <> 'church_member') AS administrator_count
        FROM churches c WHERE ${where.join(" AND ")} ORDER BY c.name ASC LIMIT ? OFFSET ?`,
          [...params, pageSize, offset],
        );
        const [count] = await db().execute(
          `SELECT COUNT(*) AS total FROM churches c WHERE ${where.join(" AND ")}`,
          params,
        );
        result.items = rows;
        result.total = Number(count[0]?.total || 0);
        return send();
      }
      if (tab === "branches") {
        const where = ["c.org_id = ?"];
        const params = [organisationId];
        if (q) {
          where.push("(b.name LIKE ? OR b.code LIKE ? OR c.name LIKE ?)");
          params.push(`%${q}%`, `%${q}%`, `%${q}%`);
        }
        if (branchId) {
          where.push("b.id = ?");
          params.push(branchId);
        }
        const [rows] = await db().execute(
          `SELECT b.id, b.church_id, b.name, b.code, b.country, b.region, b.city, b.address, b.discoverable, b.is_active, b.created_at, c.name AS church_name,
        (SELECT COUNT(*) FROM church_memberships cm WHERE cm.branch_id = b.id AND cm.status = 'active') AS active_member_count
        FROM church_branches b JOIN churches c ON c.id = b.church_id WHERE ${where.join(" AND ")} ORDER BY c.name, b.name LIMIT ? OFFSET ?`,
          [...params, pageSize, offset],
        );
        const [count] = await db().execute(
          `SELECT COUNT(*) AS total FROM church_branches b JOIN churches c ON c.id = b.church_id WHERE ${where.join(" AND ")}`,
          params,
        );
        result.items = rows;
        result.total = Number(count[0]?.total || 0);
        return send();
      }
      if (tab === "members") {
        const where = ["c.org_id = ?"];
        const params = [organisationId];
        if (q) {
          where.push(
            "(m.first_name LIKE ? OR m.last_name LIKE ? OR m.email LIKE ? OR m.membership_number LIKE ?)",
          );
          params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
        }
        if (status) {
          where.push("m.status = ?");
          params.push(status);
        }
        if (branchId) {
          where.push("m.branch_id = ?");
          params.push(branchId);
        }
        const [rows] = await db().execute(
          `SELECT m.id, m.church_id, m.branch_id, m.membership_number, m.first_name, m.last_name, m.other_names, m.email, m.phone, m.status, m.join_date, m.created_at, c.name AS church_name, b.name AS branch_name
        FROM church_members m JOIN churches c ON c.id = m.church_id LEFT JOIN church_branches b ON b.id = m.branch_id WHERE ${where.join(" AND ")} ORDER BY m.created_at DESC LIMIT ? OFFSET ?`,
          [...params, pageSize, offset],
        );
        const [count] = await db().execute(
          `SELECT COUNT(*) AS total FROM church_members m JOIN churches c ON c.id = m.church_id WHERE ${where.join(" AND ")}`,
          params,
        );
        result.items = rows;
        result.total = Number(count[0]?.total || 0);
        return send();
      }
      if (tab === "administrators") {
        const where = ["p.org_id = ?", "p.role <> 'church_member'"];
        const params = [organisationId];
        if (q) {
          where.push("(p.full_name LIKE ? OR u.email LIKE ?)");
          params.push(`%${q}%`, `%${q}%`);
        }
        if (status) {
          where.push("u.account_status = ?");
          params.push(status);
        }
        const [rows] = await db().execute(
          `SELECT u.id, u.email, u.account_status, u.last_login_at, p.full_name, p.role, p.church_id, c.name AS church_name
        FROM profiles p JOIN users u ON u.id = p.id LEFT JOIN churches c ON c.id = p.church_id WHERE ${where.join(" AND ")} ORDER BY p.full_name, u.email LIMIT ? OFFSET ?`,
          [...params, pageSize, offset],
        );
        const [count] = await db().execute(
          `SELECT COUNT(*) AS total FROM profiles p JOIN users u ON u.id = p.id WHERE ${where.join(" AND ")}`,
          params,
        );
        result.items = rows;
        result.total = Number(count[0]?.total || 0);
        return send();
      }
      if (tab === "subscriptions") {
        const where = ["c.org_id = ?"];
        const params = [organisationId];
        if (status) {
          where.push("cs.status = ?");
          params.push(status);
        }
        const [rows] = await db().execute(
          `SELECT cs.id, cs.church_id, cs.status, cs.provider, cs.current_period_start, cs.current_period_end, cs.created_at, c.name AS church_name, sp.code AS plan_code, sp.name AS plan_name, sp.price_minor, sp.currency, sp.billing_interval
        FROM church_subscriptions cs JOIN churches c ON c.id = cs.church_id LEFT JOIN subscription_plans sp ON sp.id = cs.plan_id WHERE ${where.join(" AND ")} ORDER BY cs.created_at DESC LIMIT ? OFFSET ?`,
          [...params, pageSize, offset],
        );
        const [count] = await db().execute(
          `SELECT COUNT(*) AS total FROM church_subscriptions cs JOIN churches c ON c.id = cs.church_id WHERE ${where.join(" AND ")}`,
          params,
        );
        result.items = rows;
        result.total = Number(count[0]?.total || 0);
        return send();
      }
      if (tab === "usage") {
        const where = ["c.org_id = ?"];
        const params = [organisationId];
        if (q) {
          where.push("(u.metric_key LIKE ? OR c.name LIKE ?)");
          params.push(`%${q}%`, `%${q}%`);
        }
        const [rows] = await db().execute(
          `SELECT u.id, u.church_id, u.metric_key, u.period_start, u.period_end, u.used_value, u.updated_at, c.name AS church_name
        FROM church_usage_counters u JOIN churches c ON c.id = u.church_id WHERE ${where.join(" AND ")} ORDER BY u.period_start DESC, c.name, u.metric_key LIMIT ? OFFSET ?`,
          [...params, pageSize, offset],
        );
        const [count] = await db().execute(
          `SELECT COUNT(*) AS total FROM church_usage_counters u JOIN churches c ON c.id = u.church_id WHERE ${where.join(" AND ")}`,
          params,
        );
        result.items = rows;
        result.total = Number(count[0]?.total || 0);
        return send();
      }
      if (tab === "activity") {
        const [rows] = await db().execute(
          `SELECT pal.id, pal.action, pal.entity_type, pal.entity_id, pal.metadata_json, pal.created_at, u.email AS actor_email, COALESCE(p.full_name, u.email) AS actor_name
        FROM platform_activity_logs pal LEFT JOIN users u ON u.id = pal.actor_id LEFT JOIN profiles p ON p.id = pal.actor_id
        WHERE pal.entity_id = ? OR pal.metadata_json LIKE ? ORDER BY pal.created_at DESC LIMIT ? OFFSET ?`,
          [organisationId, `%${organisationId}%`, pageSize, offset],
        );
        const [count] = await db().execute(
          "SELECT COUNT(*) AS total FROM platform_activity_logs WHERE entity_id = ? OR metadata_json LIKE ?",
          [organisationId, `%${organisationId}%`],
        );
        result.items = rows;
        result.total = Number(count[0]?.total || 0);
        return send();
      }
      return send();
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_ORGANISATION_TAB_FAILED",
        });
    }
  },
);

app.get(
  "/api/admin/platform/organisations",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const { page, pageSize, offset } = adminPagination(req.query);
      const q = String(req.query.q || "").trim();
      const status = String(req.query.status || "").trim();
      const country = String(req.query.country || "").trim();
      const where = ["1 = 1"];
      const params = [];
      if (q) {
        where.push("(o.name LIKE ? OR o.slug LIKE ?)");
        params.push(`%${q}%`, `%${q}%`);
      }
      if (status) {
        where.push("o.platform_status = ?");
        params.push(status);
      }
      if (country) {
        where.push("o.country = ?");
        params.push(country);
      }
      const sortMap = {
        name: "o.name",
        created: "o.created_at",
        status: "o.platform_status",
      };
      const sort =
        sortMap[String(req.query.sort || "created")] || sortMap.created;
      const direction =
        String(req.query.direction || "desc").toLowerCase() === "asc"
          ? "ASC"
          : "DESC";
      const [rows] = await db().execute(
        `SELECT o.*,
              (SELECT COUNT(*) FROM churches c WHERE c.org_id = o.id) AS church_count,
              (SELECT COUNT(*) FROM churches c WHERE c.org_id = o.id AND c.platform_status = 'active') AS active_church_count,
              (SELECT COUNT(*) FROM church_branches b JOIN churches c ON c.id = b.church_id WHERE c.org_id = o.id) AS branch_count,
              (SELECT COUNT(*) FROM church_members m JOIN churches c ON c.id = m.church_id WHERE c.org_id = o.id AND m.status = 'active') AS active_member_count
         FROM organizations o
        WHERE ${where.join(" AND ")}
        ORDER BY ${sort} ${direction}
        LIMIT ? OFFSET ?`,
        [...params, pageSize, offset],
      );
      const [countRows] = await db().execute(
        `SELECT COUNT(*) AS total FROM organizations o WHERE ${where.join(" AND ")}`,
        params,
      );
      const [summaryRows] = await db().execute(
        "SELECT COUNT(*) AS total, SUM(platform_status = 'active') AS active, SUM(platform_status = 'suspended') AS suspended FROM organizations",
      );
      const [churchSummary] = await db().execute(
        "SELECT COUNT(*) AS total FROM churches",
      );
      const [branchSummary] = await db().execute(
        "SELECT COUNT(*) AS total FROM church_branches",
      );
      res.json({
        success: true,
        data: {
          items: rows,
          page,
          page_size: pageSize,
          total: Number(countRows[0]?.total || 0),
          summary: {
            total: Number(summaryRows[0]?.total || 0),
            active: Number(summaryRows[0]?.active || 0),
            suspended: Number(summaryRows[0]?.suspended || 0),
            churches: Number(churchSummary[0]?.total || 0),
            branches: Number(branchSummary[0]?.total || 0),
          },
        },
        error: null,
      });
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_ORGANISATIONS_FAILED",
        });
    }
  },
);

app.get(
  "/api/admin/platform/churches",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const { page, pageSize, offset } = adminPagination(req.query);
      const q = String(req.query.q || "").trim();
      const status = String(req.query.status || "").trim();
      const organisationId = String(req.query.organisation_id || "").trim();
      const where = ["1 = 1"];
      const params = [];
      if (q) {
        where.push("(c.name LIKE ? OR c.slug LIKE ? OR o.name LIKE ?)");
        params.push(`%${q}%`, `%${q}%`, `%${q}%`);
      }
      if (status) {
        where.push("c.platform_status = ?");
        params.push(status);
      }
      if (organisationId) {
        where.push("c.org_id = ?");
        params.push(organisationId);
      }
      const sortMap = {
        name: "c.name",
        created: "c.created_at",
        status: "c.platform_status",
      };
      const sort =
        sortMap[String(req.query.sort || "created")] || sortMap.created;
      const direction =
        String(req.query.direction || "desc").toLowerCase() === "asc"
          ? "ASC"
          : "DESC";
      const [rows] = await db().execute(
        `SELECT c.*, c.org_id AS organisation_id, o.name AS organisation_name, o.billing_currency AS organisation_currency,
              COALESCE(NULLIF(c.billing_currency, ''), o.billing_currency) AS billing_currency,
              cms.discovery_code, cms.public_discoverable,
              cs.status AS subscription_status, sp.name AS subscription_plan, sp.currency AS plan_currency,
              (SELECT COUNT(*) FROM church_branches b WHERE b.church_id = c.id) AS branch_count,
              (SELECT COUNT(*) FROM church_branches b WHERE b.church_id = c.id AND b.is_active = 1) AS active_branch_count,
              (SELECT COUNT(*) FROM church_members m WHERE m.church_id = c.id AND m.status = 'active') AS active_member_count,
              (SELECT COUNT(*) FROM profiles p WHERE p.church_id = c.id AND p.role <> 'church_member') AS administrator_count,
              (SELECT COUNT(*) FROM sermons s WHERE s.church_id = c.id) AS sermon_count
         FROM churches c
         JOIN organizations o ON o.id = c.org_id
         LEFT JOIN church_mobile_settings cms ON cms.church_id = c.id
         LEFT JOIN church_subscriptions cs ON cs.church_id = c.id
         LEFT JOIN subscription_plans sp ON sp.id = cs.plan_id
        WHERE ${where.join(" AND ")}
        ORDER BY ${sort} ${direction}
        LIMIT ? OFFSET ?`,
        [...params, pageSize, offset],
      );
      const [countRows] = await db().execute(
        `SELECT COUNT(*) AS total FROM churches c JOIN organizations o ON o.id = c.org_id WHERE ${where.join(" AND ")}`,
        params,
      );
      const [summaryRows] = await db().execute(
        "SELECT COUNT(*) AS total, SUM(platform_status = 'active') AS active, SUM(platform_status = 'suspended') AS suspended FROM churches",
      );
      const [discoverableRows] = await db().execute(
        "SELECT COUNT(*) AS total FROM church_mobile_settings WHERE public_discoverable = 1 AND mobile_access_enabled = 1",
      );
      res.json({
        success: true,
        data: {
          items: rows,
          page,
          page_size: pageSize,
          total: Number(countRows[0]?.total || 0),
          summary: {
            total: Number(summaryRows[0]?.total || 0),
            active: Number(summaryRows[0]?.active || 0),
            suspended: Number(summaryRows[0]?.suspended || 0),
            discoverable: Number(discoverableRows[0]?.total || 0),
          },
        },
        error: null,
      });
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_CHURCHES_FAILED",
        });
    }
  },
);

app.post(
  "/api/admin/platform/churches",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    const connection = await db().getConnection();
    let createdOrganisationId = null;
    let createdChurchId = null;
    let invitation = null;
    try {
      const name = String(req.body.name || "").trim();
      if (!name)
        return res
          .status(400)
          .json({
            success: false,
            error: "Church name is required",
            code: "VALIDATION_ERROR",
          });
      const branch = req.body.branch || req.body.main_branch || {};
      await connection.beginTransaction();
      let organisationId = String(
        req.body.organisation_id || req.body.org_id || "",
      ).trim();
      if (organisationId) {
        const [orgRows] = await connection.execute(
          "SELECT id FROM organizations WHERE id = ? LIMIT 1",
          [organisationId],
        );
        if (!orgRows[0])
          throw Object.assign(new Error("Organisation not found"), {
            status: 400,
            code: "VALIDATION_ERROR",
          });
      } else {
        organisationId = newId();
        createdOrganisationId = organisationId;
        const organisationName = String(
          req.body.organisation_name || name,
        ).trim();
        const organisationSlug = await uniqueSlug(
          "organizations",
          req.body.organisation_slug || organisationName,
        );
        await connection.execute(
          `INSERT INTO organizations (id, name, slug, organization_type, description, country, region, city, address, contact_email, phone, website_url, billing_currency, platform_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            organisationId,
            organisationName,
            organisationSlug,
            req.body.organization_type || "church",
            req.body.organisation_description || req.body.description || null,
            req.body.country || branch.country || null,
            req.body.region || branch.region || null,
            req.body.city || branch.city || null,
            req.body.address || branch.address || null,
            req.body.contact_email || null,
            req.body.phone || branch.phone || null,
            req.body.website_url || null,
            billingCurrency(req.body.billing_currency),
            "active",
          ],
        );
      }
      const [organisationCurrencyRows] = await connection.execute(
        "SELECT billing_currency FROM organizations WHERE id = ? LIMIT 1",
        [organisationId],
      );
      const churchBillingCurrency = req.body.billing_currency
        ? billingCurrency(req.body.billing_currency)
        : null;
      const effectiveBillingCurrency =
        churchBillingCurrency ||
        billingCurrency(organisationCurrencyRows[0]?.billing_currency);
      const churchId = newId();
      createdChurchId = churchId;
      const slug = await uniqueSlug("churches", req.body.slug || name);
      await connection.execute(
        `INSERT INTO churches (id, org_id, name, slug, logo_url, description, contact_email, phone, website_url, country, region, city, address, postal_code, timezone, billing_currency, platform_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          churchId,
          organisationId,
          name,
          slug,
          req.body.logo_url || null,
          req.body.description || null,
          req.body.contact_email || null,
          req.body.phone || null,
          req.body.website_url || null,
          req.body.country || branch.country || null,
          req.body.region || branch.region || null,
          req.body.city || branch.city || null,
          req.body.address || branch.address || null,
          req.body.postal_code || branch.postal_code || null,
          req.body.timezone || branch.timezone || null,
          churchBillingCurrency,
          tenantStatus(req.body.platform_status),
        ],
      );
      const branchId = newId();
      const branchCode = normalizeDiscoveryCode(
        branch.code || `${slugify(name).slice(0, 8).toUpperCase()}-MAIN`,
      );
      const discoveryCode = normalizeDiscoveryCode(
        req.body.discovery_code ||
          `${slugify(name).replace(/-/g, "").slice(0, 8).toUpperCase()}-${randomBytes(3).toString("hex").toUpperCase()}`,
      );
      if (branchCode === discoveryCode)
        throw Object.assign(
          new Error("Church and branch codes must be different"),
          { status: 409, code: "DISCOVERY_CODE_CONFLICT" },
        );
      await assertDiscoveryCodeAvailable(branchCode, {
        churchId,
        branchId,
        executor: connection,
      });
      await assertDiscoveryCodeAvailable(discoveryCode, {
        churchId,
        branchId,
        executor: connection,
      });
      await connection.execute(
        `INSERT INTO church_branches (id, church_id, name, code, address, country, region, city, phone, postal_code, latitude, longitude, timezone, contact_email, discoverable, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          branchId,
          churchId,
          branch.name || "Main Branch",
          branchCode,
          branch.address || req.body.address || null,
          branch.country || req.body.country || null,
          branch.region || req.body.region || null,
          branch.city || req.body.city || null,
          branch.phone || req.body.phone || null,
          branch.postal_code || req.body.postal_code || null,
          coordinate(branch.latitude, "latitude"),
          coordinate(branch.longitude, "longitude"),
          branch.timezone || req.body.timezone || null,
          branch.contact_email || req.body.contact_email || null,
          branch.discoverable === undefined ? 1 : branch.discoverable ? 1 : 0,
          branch.is_active === undefined ? 1 : branch.is_active ? 1 : 0,
        ],
      );
      await connection.execute(
        `INSERT INTO church_mobile_settings (church_id, mobile_access_enabled, public_discoverable, self_registration_enabled, existing_activation_enabled, visitor_registration_enabled, membership_approval_mode, branch_selection_mode, discovery_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          churchId,
          req.body.mobile_access_enabled === false ? 0 : 1,
          req.body.public_discoverable ? 1 : 0,
          req.body.self_registration_enabled === false ? 0 : 1,
          req.body.existing_activation_enabled === false ? 0 : 1,
          req.body.visitor_registration_enabled ? 1 : 0,
          req.body.membership_approval_mode || "manual",
          req.body.branch_selection_mode || "optional",
          discoveryCode,
        ],
      );
      const subscriptionPlanId = String(
        req.body.subscription_plan_id || "",
      ).trim();
      const trialDays = Math.min(
        3650,
        Math.max(0, Number.parseInt(req.body.trial_days || "0", 10) || 0),
      );
      if (subscriptionPlanId) {
        const [planRows] = await connection.execute(
          "SELECT id, currency FROM subscription_plans WHERE id = ? AND is_active = 1 LIMIT 1",
          [subscriptionPlanId],
        );
        if (!planRows[0])
          throw Object.assign(new Error("Subscription plan not found"), {
            status: 400,
            code: "VALIDATION_ERROR",
          });
        if (
          String(planRows[0].currency || "").toUpperCase() !==
          effectiveBillingCurrency
        )
          throw Object.assign(
            new Error(
              `The selected plan uses ${planRows[0].currency}, but this church bills in ${effectiveBillingCurrency}`,
            ),
            { status: 400, code: "BILLING_CURRENCY_MISMATCH" },
          );
        if (!trialDays)
          throw Object.assign(
            new Error(
              "Trial days are required when assigning a subscription during creation",
            ),
            { status: 400, code: "VALIDATION_ERROR" },
          );
        await connection.execute(
          `INSERT INTO church_subscriptions (id, church_id, plan_id, status, provider, current_period_start, current_period_end) VALUES (?, ?, ?, 'trialing', 'manual', NOW(), DATE_ADD(NOW(), INTERVAL ${trialDays} DAY)) ON DUPLICATE KEY UPDATE plan_id = VALUES(plan_id), status = 'trialing', provider = 'manual', current_period_start = NOW(), current_period_end = DATE_ADD(NOW(), INTERVAL ${trialDays} DAY)`,
          [newId(), churchId, subscriptionPlanId],
        );
      }
      const adminUserId = String(req.body.administrator_user_id || "").trim();
      const adminEmail = String(req.body.administrator_email || "")
        .trim()
        .toLowerCase();
      if (adminUserId) {
        const [adminRows] = await connection.execute(
          "SELECT id FROM users WHERE id = ? LIMIT 1",
          [adminUserId],
        );
        if (!adminRows[0])
          throw Object.assign(new Error("Administrator identity not found"), {
            status: 400,
            code: "VALIDATION_ERROR",
          });
        await connection.execute(
          "UPDATE profiles SET org_id = ?, church_id = ?, role = 'church_admin' WHERE id = ?",
          [organisationId, churchId, adminUserId],
        );
        await connection.execute(
          "INSERT INTO access_assignments (id, user_id, role_name, scope_type, org_id, church_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
          [
            newId(),
            adminUserId,
            "church_admin",
            "church",
            organisationId,
            churchId,
            req.user.id,
          ],
        );
      } else if (adminEmail) {
        const adminId = newId();
        const rawToken = randomBytes(32).toString("hex");
        await connection.execute(
          "INSERT INTO users (id, email, password_hash, account_status) VALUES (?, ?, ?, ?)",
          [
            adminId,
            adminEmail,
            await passwordHash(randomBytes(32).toString("hex")),
            "invited",
          ],
        );
        await connection.execute(
          "INSERT INTO profiles (id, full_name, role, org_id, church_id) VALUES (?, ?, ?, ?, ?)",
          [
            adminId,
            req.body.administrator_name || adminEmail,
            "church_admin",
            organisationId,
            churchId,
          ],
        );
        await connection.execute(
          "INSERT INTO access_assignments (id, user_id, role_name, scope_type, org_id, church_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
          [
            newId(),
            adminId,
            "church_admin",
            "church",
            organisationId,
            churchId,
            req.user.id,
          ],
        );
        await connection.execute(
          "INSERT INTO access_invitations (id, email, full_name, token_hash, role_name, scope_type, org_id, church_id, invited_by, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))",
          [
            newId(),
            adminEmail,
            req.body.administrator_name || adminEmail,
            createHash("sha256").update(rawToken).digest("hex"),
            "church_admin",
            "church",
            organisationId,
            churchId,
            req.user.id,
          ],
        );
        invitation = { token: rawToken, expires_in_days: 7 };
      }
      await connection.commit();
      if (invitation?.token) {
        const rawToken = invitation.token;
        try {
          const delivery = await sendAdminInvitation({
            email: adminEmail,
            name: req.body.administrator_name || adminEmail,
            role: "Church administrator",
            token: rawToken,
          });
          invitation = delivery.sent
            ? { delivered: true, delivery_mode: "smtp", expires_in_days: 7 }
            : {
                token: rawToken,
                delivered: false,
                delivery_mode: "manual",
                expires_in_days: 7,
              };
        } catch (mailError) {
          console.warn(
            `[mailer] church administrator invitation was not delivered: ${mailError.message}`,
          );
        }
      }
      await writePlatformAudit(req, {
        action: "church.created",
        entityType: "churches",
        entityId: createdChurchId,
        metadata: {
          organisation_id: organisationId,
          created_organisation: Boolean(createdOrganisationId),
          branch_id: branchId,
        },
      });
      res
        .status(201)
        .json({
          success: true,
          data: {
            church_id: createdChurchId,
            organisation_id: organisationId,
            branch_id: branchId,
            subscription: subscriptionPlanId
              ? {
                  plan_id: subscriptionPlanId,
                  status: "trialing",
                  trial_days: trialDays,
                }
              : null,
            invitation,
          },
          error: null,
        });
    } catch (error) {
      await connection.rollback();
      res
        .status(error.code === "ER_DUP_ENTRY" ? 409 : error.status || 400)
        .json({
          success: false,
          error: error.message,
          code: error.code || "PLATFORM_CHURCH_CREATE_FAILED",
        });
    } finally {
      connection.release();
    }
  },
);

app.put(
  "/api/admin/platform/churches/:churchId",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const name = String(req.body.name || "").trim();
      if (!name)
        return res
          .status(400)
          .json({
            success: false,
            error: "Church name is required",
            code: "VALIDATION_ERROR",
          });
      const [existing] = await db().execute(
        "SELECT c.id, c.billing_currency, o.billing_currency AS organisation_currency FROM churches c JOIN organizations o ON o.id = c.org_id WHERE c.id = ? LIMIT 1",
        [req.params.churchId],
      );
      if (!existing[0])
        return res
          .status(404)
          .json({
            success: false,
            error: "Church not found",
            code: "RESOURCE_NOT_FOUND",
          });
      const slug = await uniqueSlug(
        "churches",
        req.body.slug || name,
        req.params.churchId,
      );
      const churchBillingCurrency = req.body.billing_currency
        ? billingCurrency(req.body.billing_currency)
        : null;
      const effectiveBillingCurrency =
        churchBillingCurrency || existing[0].organisation_currency || "NGN";
      await db().execute(
        `UPDATE churches SET name = ?, slug = ?, logo_url = ?, description = ?, contact_email = ?, phone = ?, website_url = ?, country = ?, region = ?, city = ?, address = ?, postal_code = ?, timezone = ?, billing_currency = ?, platform_status = ? WHERE id = ?`,
        [
          name,
          slug,
          req.body.logo_url || null,
          req.body.description || null,
          req.body.contact_email || null,
          req.body.phone || null,
          req.body.website_url || null,
          req.body.country || null,
          req.body.region || null,
          req.body.city || null,
          req.body.address || null,
          req.body.postal_code || null,
          req.body.timezone || null,
          churchBillingCurrency,
          tenantStatus(req.body.platform_status),
          req.params.churchId,
        ],
      );
      if (req.body.branch) {
        const branch = req.body.branch;
        const branchId =
          branch.id ||
          (
            await db().execute(
              "SELECT id FROM church_branches WHERE church_id = ? ORDER BY created_at ASC LIMIT 1",
              [req.params.churchId],
            )
          )[0][0]?.id;
        if (branchId) {
          const branchCode = normalizeDiscoveryCode(branch.code);
          await assertDiscoveryCodeAvailable(branchCode, {
            churchId: req.params.churchId,
            branchId,
          });
          const [churchCodeRows] = await db().execute(
            "SELECT discovery_code FROM church_mobile_settings WHERE church_id = ? LIMIT 1",
            [req.params.churchId],
          );
          if (
            branchCode &&
            normalizeDiscoveryCode(churchCodeRows[0]?.discovery_code) ===
              branchCode
          )
            throw Object.assign(
              new Error("Church and branch codes must be different"),
              { status: 409, code: "DISCOVERY_CODE_CONFLICT" },
            );
          await db().execute(
            `UPDATE church_branches SET name = ?, code = ?, address = ?, country = ?, region = ?, city = ?, phone = ?, postal_code = ?, latitude = ?, longitude = ?, timezone = ?, contact_email = ?, discoverable = ?, is_active = ? WHERE id = ? AND church_id = ?`,
            [
              branch.name || "Main Branch",
              branchCode,
              branch.address || null,
              branch.country || req.body.country || null,
              branch.region || req.body.region || null,
              branch.city || req.body.city || null,
              branch.phone || null,
              branch.postal_code || null,
              coordinate(branch.latitude, "latitude"),
              coordinate(branch.longitude, "longitude"),
              branch.timezone || req.body.timezone || null,
              branch.contact_email || null,
              branch.discoverable === false ? 0 : 1,
              branch.is_active === false ? 0 : 1,
              branchId,
              req.params.churchId,
            ],
          );
        }
      }
      await ensureMobileSettings(req.params.churchId);
      if (
        req.body.public_discoverable !== undefined ||
        req.body.self_registration_enabled !== undefined ||
        req.body.membership_approval_mode !== undefined
      )
        await db().execute(
          "UPDATE church_mobile_settings SET public_discoverable = COALESCE(?, public_discoverable), self_registration_enabled = COALESCE(?, self_registration_enabled), membership_approval_mode = COALESCE(?, membership_approval_mode) WHERE church_id = ?",
          [
            req.body.public_discoverable === undefined
              ? null
              : req.body.public_discoverable
                ? 1
                : 0,
            req.body.self_registration_enabled === undefined
              ? null
              : req.body.self_registration_enabled
                ? 1
                : 0,
            req.body.membership_approval_mode || null,
            req.params.churchId,
          ],
        );
      const subscriptionPlanId = String(
        req.body.subscription_plan_id || "",
      ).trim();
      const trialDays = Math.min(
        3650,
        Math.max(0, Number.parseInt(req.body.trial_days || "0", 10) || 0),
      );
      if (subscriptionPlanId && trialDays) {
        const [planRows] = await db().execute(
          "SELECT id, currency FROM subscription_plans WHERE id = ? AND is_active = 1 LIMIT 1",
          [subscriptionPlanId],
        );
        if (!planRows[0])
          throw Object.assign(new Error("Subscription plan not found"), {
            status: 400,
            code: "VALIDATION_ERROR",
          });
        if (
          String(planRows[0].currency || "").toUpperCase() !==
          String(effectiveBillingCurrency).toUpperCase()
        )
          throw Object.assign(
            new Error(
              `The selected plan uses ${planRows[0].currency}, but this church bills in ${effectiveBillingCurrency}`,
            ),
            { status: 400, code: "BILLING_CURRENCY_MISMATCH" },
          );
        await db().execute(
          `INSERT INTO church_subscriptions (id, church_id, plan_id, status, provider, current_period_start, current_period_end) VALUES (?, ?, ?, 'trialing', 'manual', NOW(), DATE_ADD(NOW(), INTERVAL ${trialDays} DAY)) ON DUPLICATE KEY UPDATE plan_id = VALUES(plan_id), status = 'trialing', provider = 'manual', current_period_start = NOW(), current_period_end = DATE_ADD(NOW(), INTERVAL ${trialDays} DAY)`,
          [newId(), req.params.churchId, subscriptionPlanId],
        );
      }
      await writePlatformAudit(req, {
        action: "church.updated",
        entityType: "churches",
        entityId: req.params.churchId,
        metadata: { name, slug },
      });
      const [rows] = await db().execute("SELECT * FROM churches WHERE id = ?", [
        req.params.churchId,
      ]);
      res.json({ success: true, data: rows[0], error: null });
    } catch (error) {
      res
        .status(error.code === "ER_DUP_ENTRY" ? 409 : error.status || 400)
        .json({
          success: false,
          error: error.message,
          code: error.code || "PLATFORM_CHURCH_UPDATE_FAILED",
        });
    }
  },
);

app.put(
  "/api/admin/platform/churches/:churchId/subscription",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const planId = String(req.body.plan_id || "").trim();
      const trialDays = Math.min(
        3650,
        Math.max(1, Number.parseInt(req.body.trial_days || "0", 10) || 0),
      );
      if (!planId || !trialDays)
        return res
          .status(400)
          .json({
            success: false,
            error: "Plan and trial days are required",
            code: "VALIDATION_ERROR",
          });
      const [churchRows] = await db().execute(
        "SELECT c.id, c.name, c.billing_currency, o.billing_currency AS organisation_currency FROM churches c JOIN organizations o ON o.id = c.org_id WHERE c.id = ? LIMIT 1",
        [req.params.churchId],
      );
      if (!churchRows[0])
        return res
          .status(404)
          .json({
            success: false,
            error: "Church not found",
            code: "RESOURCE_NOT_FOUND",
          });
      const effectiveCurrency = String(
        churchRows[0].billing_currency ||
          churchRows[0].organisation_currency ||
          "NGN",
      ).toUpperCase();
      const [planRows] = await db().execute(
        "SELECT id, code, name, price_minor, currency, billing_interval FROM subscription_plans WHERE id = ? AND is_active = 1 LIMIT 1",
        [planId],
      );
      if (!planRows[0])
        return res
          .status(400)
          .json({
            success: false,
            error: "Subscription plan not found",
            code: "VALIDATION_ERROR",
          });
      if (
        String(planRows[0].currency || "").toUpperCase() !== effectiveCurrency
      )
        return res
          .status(400)
          .json({
            success: false,
            error: `The selected plan uses ${planRows[0].currency}, but this church bills in ${effectiveCurrency}`,
            code: "BILLING_CURRENCY_MISMATCH",
          });
      await db().execute(
        `INSERT INTO church_subscriptions (id, church_id, plan_id, status, provider, current_period_start, current_period_end) VALUES (?, ?, ?, 'trialing', 'manual', NOW(), DATE_ADD(NOW(), INTERVAL ${trialDays} DAY)) ON DUPLICATE KEY UPDATE plan_id = VALUES(plan_id), status = 'trialing', provider = 'manual', current_period_start = NOW(), current_period_end = DATE_ADD(NOW(), INTERVAL ${trialDays} DAY)`,
        [newId(), req.params.churchId, planId],
      );
      await writePlatformAudit(req, {
        action: "church.subscription.trial_assigned",
        entityType: "church_subscriptions",
        entityId: req.params.churchId,
        metadata: {
          plan_id: planId,
          trial_days: trialDays,
          currency: effectiveCurrency,
        },
      });
      const [subscriptionRows] = await db().execute(
        `SELECT cs.id, cs.status, cs.provider, cs.current_period_start, cs.current_period_end, sp.id AS plan_id, sp.code AS plan_code, sp.name AS plan_name, sp.price_minor, sp.currency, sp.billing_interval FROM church_subscriptions cs JOIN subscription_plans sp ON sp.id = cs.plan_id WHERE cs.church_id = ? LIMIT 1`,
        [req.params.churchId],
      );
      res.json({
        success: true,
        data: {
          ...subscriptionRows[0],
          billing_currency: effectiveCurrency,
          trial_days: trialDays,
        },
        error: null,
      });
    } catch (error) {
      res
        .status(error.status || 400)
        .json({
          success: false,
          error: error.message,
          code: error.code || "PLATFORM_SUBSCRIPTION_UPDATE_FAILED",
        });
    }
  },
);

app.patch(
  "/api/admin/platform/churches/:churchId/status",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const status = tenantStatus(req.body.status, "active");
      const [result] = await db().execute(
        "UPDATE churches SET platform_status = ?, suspended_at = ?, suspended_by = ? WHERE id = ?",
        [
          status,
          status === "suspended" ? new Date() : null,
          status === "suspended" ? req.user.id : null,
          req.params.churchId,
        ],
      );
      if (!result.affectedRows)
        return res
          .status(404)
          .json({
            success: false,
            error: "Church not found",
            code: "RESOURCE_NOT_FOUND",
          });
      await writePlatformAudit(req, {
        action: `church.${status === "suspended" ? "suspended" : "reactivated"}`,
        entityType: "churches",
        entityId: req.params.churchId,
        metadata: { status },
      });
      res.json({ success: true, data: { status }, error: null });
    } catch (error) {
      res
        .status(error.status || 400)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_CHURCH_STATUS_FAILED",
        });
    }
  },
);

app.get(
  "/api/admin/platform/churches/:churchId",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const [churchRows] = await db().execute(
        `SELECT c.*, c.org_id AS organisation_id,
              o.name AS organisation_name, o.slug AS organisation_slug
         FROM churches c JOIN organizations o ON o.id = c.org_id
        WHERE c.id = ? LIMIT 1`,
        [req.params.churchId],
      );
      if (!churchRows[0])
        return res
          .status(404)
          .json({
            success: false,
            error: "Church not found",
            code: "RESOURCE_NOT_FOUND",
          });
      const [branches] = await db().execute(
        "SELECT b.*, (SELECT COUNT(*) FROM church_memberships cm WHERE cm.branch_id = b.id AND cm.status = 'active') AS member_count FROM church_branches b WHERE b.church_id = ? ORDER BY b.name ASC",
        [req.params.churchId],
      );
      const [subscriptionRows] = await db().execute(
        `SELECT cs.id, cs.status, cs.provider, cs.current_period_start, cs.current_period_end, sp.code AS plan_code, sp.name AS plan_name,
              sp.currency AS plan_currency, COALESCE(NULLIF(c.billing_currency, ''), o.billing_currency, sp.currency) AS billing_currency
         FROM church_subscriptions cs
         JOIN churches c ON c.id = cs.church_id
         JOIN organizations o ON o.id = c.org_id
         LEFT JOIN subscription_plans sp ON sp.id = cs.plan_id
        WHERE cs.church_id = ?
        ORDER BY cs.created_at DESC LIMIT 1`,
        [req.params.churchId],
      );
      const [memberRows] = await db().execute(
        "SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active, SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending FROM church_members WHERE church_id = ?",
        [req.params.churchId],
      );
      const [adminRows] = await db().execute(
        "SELECT COUNT(*) AS total FROM profiles WHERE church_id = ? AND role <> 'church_member'",
        [req.params.churchId],
      );
      const [administrators] = await db().execute(
        "SELECT u.id, u.email, u.account_status, u.last_login_at, p.full_name, p.role FROM users u JOIN profiles p ON p.id = u.id WHERE p.church_id = ? AND p.role <> 'church_member' ORDER BY p.full_name, u.email",
        [req.params.churchId],
      );
      const [sermons] = await db().execute(
        "SELECT id, title, preacher, sermon_date, status, published_at, branch_id, created_at FROM sermons WHERE church_id = ? ORDER BY sermon_date DESC, created_at DESC LIMIT 100",
        [req.params.churchId],
      );
      const [events] = await db().execute(
        "SELECT id, title, event_type, starts_at, ends_at, status, registration_enabled, branch_id FROM church_events WHERE church_id = ? ORDER BY starts_at DESC LIMIT 100",
        [req.params.churchId],
      );
      const [mobile] = await db().execute(
        "SELECT * FROM church_mobile_settings WHERE church_id = ? LIMIT 1",
        [req.params.churchId],
      );
      const [usage] = await db().execute(
        "SELECT metric_key, period_start, period_end, used_value FROM church_usage_counters WHERE church_id = ? ORDER BY period_start DESC, metric_key",
        [req.params.churchId],
      );
      const [activity] = await db().execute(
        "SELECT al.*, u.email AS actor_email, COALESCE(p.full_name, u.email) AS actor_name FROM activity_logs al LEFT JOIN users u ON u.id = al.actor_id LEFT JOIN profiles p ON p.id = al.actor_id WHERE al.church_id = ? ORDER BY al.created_at DESC LIMIT 100",
        [req.params.churchId],
      );
      res.json({
        success: true,
        data: {
          church: churchRows[0],
          branches,
          subscription: subscriptionRows[0] || null,
          mobile: mobile[0] || null,
          administrators,
          sermons,
          events,
          usage,
          activity,
          metrics: {
            members: Number(memberRows[0]?.total || 0),
            active_members: Number(memberRows[0]?.active || 0),
            pending_members: Number(memberRows[0]?.pending || 0),
            administrators: Number(adminRows[0]?.total || 0),
            sermons: sermons.length,
            events: events.length,
          },
        },
        error: null,
      });
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_CHURCH_DETAIL_FAILED",
        });
    }
  },
);

const PLATFORM_CHURCH_TABS = new Set([
  "overview",
  "branches",
  "members",
  "administrators",
  "sermons",
  "events",
  "mobile",
  "subscription",
  "usage",
  "activity",
  "settings",
]);

app.get(
  "/api/admin/platform/churches/:churchId/tabs/:tab",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const churchId = req.params.churchId;
      const tab = String(req.params.tab || "").toLowerCase();
      if (!PLATFORM_CHURCH_TABS.has(tab))
        return res
          .status(404)
          .json({
            success: false,
            error: "Church section not found",
            code: "RESOURCE_NOT_FOUND",
          });
      const [churchRows] = await db().execute(
        `SELECT c.*, c.org_id AS organisation_id, o.name AS organisation_name, o.slug AS organisation_slug, o.billing_currency AS organisation_currency
      FROM churches c JOIN organizations o ON o.id = c.org_id WHERE c.id = ? LIMIT 1`,
        [churchId],
      );
      if (!churchRows[0])
        return res
          .status(404)
          .json({
            success: false,
            error: "Church not found",
            code: "RESOURCE_NOT_FOUND",
          });
      const { page, pageSize, offset } = adminPagination(req.query);
      const q = String(req.query.q || "").trim();
      const status = String(req.query.status || "").trim();
      const branchId = String(req.query.branch_id || "").trim();
      const result = { tab, page, page_size: pageSize, total: 0, items: [] };
      const send = () =>
        res.json({
          success: true,
          data: { church: churchRows[0], ...result },
          error: null,
        });
      if (tab === "overview" || tab === "settings") {
        const [metrics] = await db().execute(
          `SELECT
        (SELECT COUNT(*) FROM church_branches WHERE church_id = ?) AS branches,
        (SELECT COUNT(*) FROM church_branches WHERE church_id = ? AND is_active = 1) AS active_branches,
        (SELECT COUNT(*) FROM church_members WHERE church_id = ?) AS members,
        (SELECT COUNT(*) FROM church_members WHERE church_id = ? AND status = 'active') AS active_members,
        (SELECT COUNT(*) FROM church_members WHERE church_id = ? AND status = 'pending') AS pending_members,
        (SELECT COUNT(*) FROM profiles WHERE church_id = ? AND role <> 'church_member') AS administrators,
        (SELECT COUNT(*) FROM sermons WHERE church_id = ?) AS sermons,
        (SELECT COUNT(*) FROM church_events WHERE church_id = ?) AS events,
        (SELECT COUNT(*) FROM church_announcements WHERE church_id = ?) AS announcements`,
          Array(9).fill(churchId),
        );
        const [subscription] = await db().execute(
          `SELECT cs.id, cs.status, cs.provider, cs.current_period_start, cs.current_period_end, sp.code AS plan_code, sp.name AS plan_name, sp.price_minor, sp.currency, sp.billing_interval
        FROM church_subscriptions cs LEFT JOIN subscription_plans sp ON sp.id = cs.plan_id WHERE cs.church_id = ? ORDER BY cs.created_at DESC LIMIT 1`,
          [churchId],
        );
        const [mobile] = await db().execute(
          "SELECT * FROM church_mobile_settings WHERE church_id = ? LIMIT 1",
          [churchId],
        );
        result.metrics = metrics[0] || {};
        result.subscription = subscription[0] || null;
        result.mobile = mobile[0] || null;
        return send();
      }
      if (tab === "branches") {
        const where = ["b.church_id = ?"];
        const params = [churchId];
        if (q) {
          where.push("(b.name LIKE ? OR b.code LIKE ?)");
          params.push(`%${q}%`, `%${q}%`);
        }
        if (status) {
          where.push("b.is_active = ?");
          params.push(status === "active" ? 1 : 0);
        }
        const [rows] = await db().execute(
          `SELECT b.*, (SELECT COUNT(*) FROM church_memberships cm WHERE cm.branch_id = b.id AND cm.status = 'active') AS active_member_count FROM church_branches b WHERE ${where.join(" AND ")} ORDER BY b.name LIMIT ? OFFSET ?`,
          [...params, pageSize, offset],
        );
        const [count] = await db().execute(
          `SELECT COUNT(*) AS total FROM church_branches b WHERE ${where.join(" AND ")}`,
          params,
        );
        result.items = rows;
        result.total = Number(count[0]?.total || 0);
        return send();
      }
      if (tab === "members") {
        const where = ["m.church_id = ?"];
        const params = [churchId];
        if (q) {
          where.push(
            "(m.first_name LIKE ? OR m.last_name LIKE ? OR m.email LIKE ? OR m.membership_number LIKE ?)",
          );
          params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
        }
        if (status) {
          where.push("m.status = ?");
          params.push(status);
        }
        if (branchId) {
          where.push("m.branch_id = ?");
          params.push(branchId);
        }
        const [rows] = await db().execute(
          `SELECT m.id, m.branch_id, m.membership_number, m.first_name, m.last_name, m.other_names, m.email, m.phone, m.status, m.join_date, m.created_at, b.name AS branch_name FROM church_members m LEFT JOIN church_branches b ON b.id = m.branch_id WHERE ${where.join(" AND ")} ORDER BY m.created_at DESC LIMIT ? OFFSET ?`,
          [...params, pageSize, offset],
        );
        const [count] = await db().execute(
          `SELECT COUNT(*) AS total FROM church_members m WHERE ${where.join(" AND ")}`,
          params,
        );
        result.items = rows;
        result.total = Number(count[0]?.total || 0);
        return send();
      }
      if (tab === "administrators") {
        const where = ["p.church_id = ?", "p.role <> 'church_member'"];
        const params = [churchId];
        if (q) {
          where.push("(p.full_name LIKE ? OR u.email LIKE ?)");
          params.push(`%${q}%`, `%${q}%`);
        }
        if (status) {
          where.push("u.account_status = ?");
          params.push(status);
        }
        const [rows] = await db().execute(
          `SELECT u.id, u.email, u.account_status, u.last_login_at, p.full_name, p.role, p.created_at FROM profiles p JOIN users u ON u.id = p.id WHERE ${where.join(" AND ")} ORDER BY p.full_name, u.email LIMIT ? OFFSET ?`,
          [...params, pageSize, offset],
        );
        const [count] = await db().execute(
          `SELECT COUNT(*) AS total FROM profiles p JOIN users u ON u.id = p.id WHERE ${where.join(" AND ")}`,
          params,
        );
        result.items = rows;
        result.total = Number(count[0]?.total || 0);
        return send();
      }
      if (tab === "sermons") {
        const where = ["s.church_id = ?"];
        const params = [churchId];
        if (q) {
          where.push("(s.title LIKE ? OR s.preacher LIKE ?)");
          params.push(`%${q}%`, `%${q}%`);
        }
        if (status) {
          where.push("s.status = ?");
          params.push(status);
        }
        const [rows] = await db().execute(
          `SELECT s.id, s.title, s.preacher, s.sermon_date, s.status, s.published_at, s.branch_id, s.created_at, b.name AS branch_name FROM sermons s LEFT JOIN church_branches b ON b.id = s.branch_id WHERE ${where.join(" AND ")} ORDER BY s.sermon_date DESC, s.created_at DESC LIMIT ? OFFSET ?`,
          [...params, pageSize, offset],
        );
        const [count] = await db().execute(
          `SELECT COUNT(*) AS total FROM sermons s WHERE ${where.join(" AND ")}`,
          params,
        );
        result.items = rows;
        result.total = Number(count[0]?.total || 0);
        return send();
      }
      if (tab === "events") {
        const where = ["e.church_id = ?"];
        const params = [churchId];
        if (q) {
          where.push("(e.title LIKE ? OR e.event_type LIKE ?)");
          params.push(`%${q}%`, `%${q}%`);
        }
        if (status) {
          where.push("e.status = ?");
          params.push(status);
        }
        const [rows] = await db().execute(
          `SELECT e.id, e.title, e.event_type, e.starts_at, e.ends_at, e.status, e.registration_enabled, e.registration_capacity, e.branch_id, b.name AS branch_name FROM church_events e LEFT JOIN church_branches b ON b.id = e.branch_id WHERE ${where.join(" AND ")} ORDER BY e.starts_at DESC LIMIT ? OFFSET ?`,
          [...params, pageSize, offset],
        );
        const [count] = await db().execute(
          `SELECT COUNT(*) AS total FROM church_events e WHERE ${where.join(" AND ")}`,
          params,
        );
        result.items = rows;
        result.total = Number(count[0]?.total || 0);
        return send();
      }
      if (tab === "mobile") {
        const [rows] = await db().execute(
          "SELECT * FROM church_mobile_settings WHERE church_id = ? LIMIT 1",
          [churchId],
        );
        result.items = rows;
        result.total = rows.length;
        return send();
      }
      if (tab === "subscription") {
        const [subscription] = await db().execute(
          `SELECT cs.id, cs.status, cs.provider, cs.provider_customer_id, cs.provider_subscription_id, cs.current_period_start, cs.current_period_end, cs.created_at, cs.updated_at, sp.code AS plan_code, sp.name AS plan_name, sp.price_minor, sp.currency, sp.billing_interval
        FROM church_subscriptions cs LEFT JOIN subscription_plans sp ON sp.id = cs.plan_id WHERE cs.church_id = ? ORDER BY cs.created_at DESC LIMIT 1`,
          [churchId],
        );
        const [events] = await db().execute(
          "SELECT id, provider, event_type, provider_event_id, processed_at, created_at FROM subscription_events WHERE church_id = ? ORDER BY created_at DESC LIMIT 50",
          [churchId],
        );
        result.subscription = subscription[0] || null;
        result.items = events;
        result.total = events.length;
        return send();
      }
      if (tab === "usage") {
        const [rows] = await db().execute(
          "SELECT id, metric_key, period_start, period_end, used_value, updated_at FROM church_usage_counters WHERE church_id = ? ORDER BY period_start DESC, metric_key LIMIT ? OFFSET ?",
          [churchId, pageSize, offset],
        );
        const [count] = await db().execute(
          "SELECT COUNT(*) AS total FROM church_usage_counters WHERE church_id = ?",
          [churchId],
        );
        result.items = rows;
        result.total = Number(count[0]?.total || 0);
        return send();
      }
      if (tab === "activity") {
        const [rows] = await db().execute(
          `SELECT al.id, al.action, al.entity_type, al.entity_id, al.metadata_json, al.created_at, u.email AS actor_email, COALESCE(p.full_name, u.email) AS actor_name FROM activity_logs al LEFT JOIN users u ON u.id = al.actor_id LEFT JOIN profiles p ON p.id = al.actor_id WHERE al.church_id = ? ORDER BY al.created_at DESC LIMIT ? OFFSET ?`,
          [churchId, pageSize, offset],
        );
        const [count] = await db().execute(
          "SELECT COUNT(*) AS total FROM activity_logs WHERE church_id = ?",
          [churchId],
        );
        result.items = rows;
        result.total = Number(count[0]?.total || 0);
        return send();
      }
      return send();
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_CHURCH_TAB_FAILED",
        });
    }
  },
);

app.get(
  "/api/admin/platform/branches",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const { page, pageSize, offset } = adminPagination(req.query);
      const q = String(req.query.q || "").trim();
      const organisationId = String(req.query.organisation_id || "").trim();
      const churchId = String(req.query.church_id || "").trim();
      const country = String(req.query.country || "").trim();
      const city = String(req.query.city || "").trim();
      const status = String(req.query.status || "").trim();
      const where = ["1 = 1"];
      const params = [];
      if (q) {
        where.push(
          "(b.name LIKE ? OR b.code LIKE ? OR c.name LIKE ? OR o.name LIKE ?)",
        );
        params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
      }
      if (organisationId) {
        where.push("c.org_id = ?");
        params.push(organisationId);
      }
      if (churchId) {
        where.push("b.church_id = ?");
        params.push(churchId);
      }
      if (country) {
        where.push("b.country = ?");
        params.push(country);
      }
      if (city) {
        where.push("b.city = ?");
        params.push(city);
      }
      if (status) {
        where.push("b.is_active = ?");
        params.push(status === "active" ? 1 : 0);
      }
      const [rows] = await db().execute(
        `SELECT b.*, c.name AS church_name, c.org_id AS organisation_id, o.name AS organisation_name, (SELECT COUNT(*) FROM church_memberships cm WHERE cm.branch_id = b.id AND cm.status = 'active') AS member_count FROM church_branches b JOIN churches c ON c.id = b.church_id JOIN organizations o ON o.id = c.org_id WHERE ${where.join(" AND ")} ORDER BY o.name, c.name, b.name LIMIT ? OFFSET ?`,
        [...params, pageSize, offset],
      );
      const [countRows] = await db().execute(
        `SELECT COUNT(*) AS total FROM church_branches b JOIN churches c ON c.id = b.church_id JOIN organizations o ON o.id = c.org_id WHERE ${where.join(" AND ")}`,
        params,
      );
      res.json({
        success: true,
        data: {
          items: rows,
          page,
          page_size: pageSize,
          total: Number(countRows[0]?.total || 0),
        },
        error: null,
      });
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_BRANCHES_FAILED",
        });
    }
  },
);

app.post(
  "/api/admin/platform/branches",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const churchId = String(req.body.church_id || "").trim();
      const name = String(req.body.name || "").trim();
      if (!churchId || !name)
        return res
          .status(400)
          .json({
            success: false,
            error: "Church and branch name are required",
            code: "VALIDATION_ERROR",
          });
      const [churchRows] = await db().execute(
        "SELECT id FROM churches WHERE id = ? LIMIT 1",
        [churchId],
      );
      if (!churchRows[0])
        return res
          .status(400)
          .json({
            success: false,
            error: "Church not found",
            code: "VALIDATION_ERROR",
          });
      const id = newId();
      const branchCode = normalizeDiscoveryCode(req.body.code);
      await assertDiscoveryCodeAvailable(branchCode, {
        churchId,
        branchId: id,
      });
      const [churchCodeRows] = await db().execute(
        "SELECT discovery_code FROM church_mobile_settings WHERE church_id = ? LIMIT 1",
        [churchId],
      );
      if (
        branchCode &&
        normalizeDiscoveryCode(churchCodeRows[0]?.discovery_code) === branchCode
      )
        throw Object.assign(
          new Error("Church and branch codes must be different"),
          { status: 409, code: "DISCOVERY_CODE_CONFLICT" },
        );
      await db().execute(
        `INSERT INTO church_branches (id, church_id, name, code, address, country, region, city, phone, postal_code, latitude, longitude, timezone, contact_email, discoverable, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          churchId,
          name,
          branchCode,
          req.body.address || null,
          req.body.country || null,
          req.body.region || null,
          req.body.city || null,
          req.body.phone || null,
          req.body.postal_code || null,
          coordinate(req.body.latitude, "latitude"),
          coordinate(req.body.longitude, "longitude"),
          req.body.timezone || null,
          req.body.contact_email || null,
          req.body.discoverable === false ? 0 : 1,
          req.body.is_active === false ? 0 : 1,
        ],
      );
      await writePlatformAudit(req, {
        action: "branch.created",
        entityType: "church_branches",
        entityId: id,
        metadata: { church_id: churchId, name },
      });
      const [rows] = await db().execute(
        "SELECT * FROM church_branches WHERE id = ?",
        [id],
      );
      res.status(201).json({ success: true, data: rows[0], error: null });
    } catch (error) {
      res
        .status(error.code === "ER_DUP_ENTRY" ? 409 : error.status || 400)
        .json({
          success: false,
          error: error.message,
          code: error.code || "PLATFORM_BRANCH_CREATE_FAILED",
        });
    }
  },
);

app.get(
  "/api/admin/platform/branches/:branchId",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const [rows] = await db().execute(
        `SELECT b.*, c.name AS church_name, c.org_id AS organisation_id, o.name AS organisation_name, (SELECT COUNT(*) FROM church_memberships cm WHERE cm.branch_id = b.id AND cm.status = 'active') AS member_count FROM church_branches b JOIN churches c ON c.id = b.church_id JOIN organizations o ON o.id = c.org_id WHERE b.id = ? LIMIT 1`,
        [req.params.branchId],
      );
      if (!rows[0])
        return res
          .status(404)
          .json({
            success: false,
            error: "Branch not found",
            code: "RESOURCE_NOT_FOUND",
          });
      const [admins] = await db().execute(
        "SELECT u.id, u.email, p.full_name, p.role, u.account_status FROM users u JOIN profiles p ON p.id = u.id JOIN church_memberships cm ON cm.user_id = u.id WHERE cm.branch_id = ? AND p.role <> 'church_member'",
        [req.params.branchId],
      );
      res.json({
        success: true,
        data: { branch: rows[0], administrators: admins },
        error: null,
      });
    } catch (error) {
      res
        .status(500)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_BRANCH_DETAIL_FAILED",
        });
    }
  },
);

app.put(
  "/api/admin/platform/branches/:branchId",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const name = String(req.body.name || "").trim();
      if (!name)
        return res
          .status(400)
          .json({
            success: false,
            error: "Branch name is required",
            code: "VALIDATION_ERROR",
          });
      const [branchRows] = await db().execute(
        "SELECT church_id FROM church_branches WHERE id = ? LIMIT 1",
        [req.params.branchId],
      );
      if (!branchRows[0])
        return res
          .status(404)
          .json({
            success: false,
            error: "Branch not found",
            code: "RESOURCE_NOT_FOUND",
          });
      const branchCode = normalizeDiscoveryCode(req.body.code);
      await assertDiscoveryCodeAvailable(branchCode, {
        churchId: branchRows[0].church_id,
        branchId: req.params.branchId,
      });
      const [churchCodeRows] = await db().execute(
        "SELECT discovery_code FROM church_mobile_settings WHERE church_id = ? LIMIT 1",
        [branchRows[0].church_id],
      );
      if (
        branchCode &&
        normalizeDiscoveryCode(churchCodeRows[0]?.discovery_code) === branchCode
      )
        throw Object.assign(
          new Error("Church and branch codes must be different"),
          { status: 409, code: "DISCOVERY_CODE_CONFLICT" },
        );
      const [result] = await db().execute(
        `UPDATE church_branches SET name = ?, code = ?, address = ?, country = ?, region = ?, city = ?, phone = ?, postal_code = ?, latitude = ?, longitude = ?, timezone = ?, contact_email = ?, discoverable = ?, is_active = ? WHERE id = ?`,
        [
          name,
          branchCode,
          req.body.address || null,
          req.body.country || null,
          req.body.region || null,
          req.body.city || null,
          req.body.phone || null,
          req.body.postal_code || null,
          coordinate(req.body.latitude, "latitude"),
          coordinate(req.body.longitude, "longitude"),
          req.body.timezone || null,
          req.body.contact_email || null,
          req.body.discoverable === false ? 0 : 1,
          req.body.is_active === false ? 0 : 1,
          req.params.branchId,
        ],
      );
      if (!result.affectedRows)
        return res
          .status(404)
          .json({
            success: false,
            error: "Branch not found",
            code: "RESOURCE_NOT_FOUND",
          });
      await writePlatformAudit(req, {
        action: "branch.updated",
        entityType: "church_branches",
        entityId: req.params.branchId,
        metadata: { name },
      });
      const [rows] = await db().execute(
        "SELECT * FROM church_branches WHERE id = ?",
        [req.params.branchId],
      );
      res.json({ success: true, data: rows[0], error: null });
    } catch (error) {
      res
        .status(error.status || 400)
        .json({
          success: false,
          error: error.message,
          code: error.code || "PLATFORM_BRANCH_UPDATE_FAILED",
        });
    }
  },
);

app.patch(
  "/api/admin/platform/branches/:branchId/status",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const isActive = String(req.body.status || "active") === "active" ? 1 : 0;
      const [result] = await db().execute(
        "UPDATE church_branches SET is_active = ? WHERE id = ?",
        [isActive, req.params.branchId],
      );
      if (!result.affectedRows)
        return res
          .status(404)
          .json({
            success: false,
            error: "Branch not found",
            code: "RESOURCE_NOT_FOUND",
          });
      await writePlatformAudit(req, {
        action: `branch.${isActive ? "reactivated" : "suspended"}`,
        entityType: "church_branches",
        entityId: req.params.branchId,
        metadata: { status: isActive ? "active" : "inactive" },
      });
      res.json({
        success: true,
        data: { status: isActive ? "active" : "inactive" },
        error: null,
      });
    } catch (error) {
      res
        .status(error.status || 400)
        .json({
          success: false,
          error: error.message,
          code: "PLATFORM_BRANCH_STATUS_FAILED",
        });
    }
  },
);

async function auditChurchId(req, table, body, fallback = null) {
  const payload = body?.payload || {};
  if (payload.church_id) return payload.church_id;
  if (!TABLE_COLUMNS[table]?.includes("church_id"))
    return fallback || req.user?.church_id || null;
  const idFilter = (body?.filters || []).find(
    (filter) => filter.column === "id" && filter.operator === "eq",
  );
  if (idFilter) {
    const [rows] = await db().execute(
      `SELECT church_id FROM \`${table}\` WHERE id = ? LIMIT 1`,
      [idFilter.value],
    );
    if (rows[0]?.church_id) return rows[0].church_id;
  }
  return fallback || req.user?.church_id || null;
}

function publicColumns(table, requested = "*") {
  const allowed = TABLE_COLUMNS[table];
  if (!allowed) throw new Error(`Unsupported table: ${table}`);
  if (requested === "*" || !requested)
    return allowed.map((column) => `\`${column}\``).join(", ");
  const columns = requested
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (columns.some((column) => !allowed.includes(column)))
    throw new Error("Unsupported column in query");
  return columns.map((column) => `\`${column}\``).join(", ");
}

function filtersFor(body, table) {
  const allowed = TABLE_COLUMNS[table];
  const filters = Array.isArray(body.filters) ? body.filters : [];
  const clauses = [];
  const params = [];
  for (const filter of filters) {
    if (!allowed.includes(filter.column) || filter.operator !== "eq")
      throw new Error("Only equality filters are supported");
    clauses.push(`\`${filter.column}\` = ?`);
    params.push(jsonValue(filter.value));
  }
  return { clauses, params };
}

function baseScopeFor(table, user, method) {
  if (!user) {
    if (method === "select" && table === "church_announcements") {
      return {
        sql: "`status` = 'published' AND (`publish_at` IS NULL OR `publish_at` <= NOW()) AND (`expires_at` IS NULL OR `expires_at` > NOW())",
        params: [],
      };
    }
    if (method === "select" && table === "church_events") {
      return {
        sql: "`status` = 'scheduled' AND `starts_at` >= NOW()",
        params: [],
      };
    }
    if (method === "select" && table === "sermons") {
      return { sql: "`status` = 'published'", params: [] };
    }
    if (method === "select" && PUBLIC_READ_TABLES.has(table))
      return { sql: "1=1", params: [] };
    throw Object.assign(new Error("Authentication required"), { status: 401 });
  }

  if (user.role === "super_admin") return { sql: "1=1", params: [] };
  // First-run setup creates the organization and church before the profile is
  // linked to either one. The API still requires an authenticated account.
  if (
    method === "insert" &&
    (table === "organizations" ||
      table === "churches" ||
      table === "live_sessions") &&
    !user.org_id
  ) {
    return { sql: "1=1", params: [] };
  }
  if (
    [
      "platform_settings",
      "platform_activity_logs",
      "permissions",
      "role_permissions",
      "user_permissions",
    ].includes(table)
  ) {
    throw Object.assign(new Error("Super administrator access required"), {
      status: 403,
    });
  }

  if (table === "profiles") {
    if (user.role === "branch_admin") {
      const ids = user.branch_ids || [];
      if (!ids.length) return { sql: "`id` = ?", params: [user.id] };
      return {
        sql: `(\`id\` = ? OR \`id\` IN (SELECT user_id FROM church_memberships WHERE branch_id IN (${ids.map(() => "?").join(", ")})))`,
        params: [user.id, ...ids],
      };
    }
    return ADMIN_ROLES.has(user.role) && user.org_id
      ? { sql: "`org_id` = ?", params: [user.org_id] }
      : { sql: "`id` = ?", params: [user.id] };
  }
  if (table === "organizations")
    return user.org_id
      ? { sql: "`id` = ?", params: [user.org_id] }
      : { sql: "1=0", params: [] };
  if (table === "church_members") {
    if (!user.org_id) return { sql: "1=0", params: [] };
    if (user.role === "branch_admin") {
      const ids = user.branch_ids || [];
      return ids.length
        ? {
            sql: "`branch_id` IN (" + ids.map(() => "?").join(", ") + ")",
            params: ids,
          }
        : { sql: "1=0", params: [] };
    }
    if (user.role === "org_admin")
      return {
        sql: "`church_id` IN (SELECT id FROM churches WHERE org_id = ?)",
        params: [user.org_id],
      };
    return user.church_id
      ? { sql: "`church_id` = ?", params: [user.church_id] }
      : { sql: "1=0", params: [] };
  }
  if (["member_families", "church_groups"].includes(table)) {
    if (!user.org_id) return { sql: "1=0", params: [] };
    if (user.role === "branch_admin") {
      const ids = user.branch_ids || [];
      return ids.length
        ? {
            sql: "`branch_id` IN (" + ids.map(() => "?").join(", ") + ")",
            params: ids,
          }
        : { sql: "1=0", params: [] };
    }
    if (user.role === "org_admin")
      return {
        sql: "`church_id` IN (SELECT id FROM churches WHERE org_id = ?)",
        params: [user.org_id],
      };
    return user.church_id
      ? { sql: "`church_id` = ?", params: [user.church_id] }
      : { sql: "1=0", params: [] };
  }
  if (table === "member_family_members") {
    if (!user.org_id) return { sql: "1=0", params: [] };
    if (user.role === "branch_admin") {
      const ids = user.branch_ids || [];
      return ids.length
        ? {
            sql: `EXISTS (SELECT 1 FROM member_families scoped_family WHERE scoped_family.id = member_family_members.family_id AND scoped_family.church_id = ? AND scoped_family.branch_id IN (${ids.map(() => "?").join(", ")}))`,
            params: [user.church_id, ...ids],
          }
        : { sql: "1=0", params: [] };
    }
    if (user.role === "org_admin")
      return {
        sql: "EXISTS (SELECT 1 FROM member_families scoped_family WHERE scoped_family.id = member_family_members.family_id AND scoped_family.church_id IN (SELECT id FROM churches WHERE org_id = ?))",
        params: [user.org_id],
      };
    return user.church_id
      ? {
          sql: "EXISTS (SELECT 1 FROM member_families scoped_family WHERE scoped_family.id = member_family_members.family_id AND scoped_family.church_id = ?)",
          params: [user.church_id],
        }
      : { sql: "1=0", params: [] };
  }
  if (table === "church_group_members") {
    if (!user.org_id) return { sql: "1=0", params: [] };
    if (user.role === "branch_admin") {
      const ids = user.branch_ids || [];
      return ids.length
        ? {
            sql: `EXISTS (SELECT 1 FROM church_groups scoped_group WHERE scoped_group.id = church_group_members.group_id AND scoped_group.church_id = ? AND scoped_group.branch_id IN (${ids.map(() => "?").join(", ")}))`,
            params: [user.church_id, ...ids],
          }
        : { sql: "1=0", params: [] };
    }
    if (user.role === "org_admin")
      return {
        sql: "EXISTS (SELECT 1 FROM church_groups scoped_group WHERE scoped_group.id = church_group_members.group_id AND scoped_group.church_id IN (SELECT id FROM churches WHERE org_id = ?))",
        params: [user.org_id],
      };
    return user.church_id
      ? {
          sql: "EXISTS (SELECT 1 FROM church_groups scoped_group WHERE scoped_group.id = church_group_members.group_id AND scoped_group.church_id = ?)",
          params: [user.church_id],
        }
      : { sql: "1=0", params: [] };
  }
  if (table === "church_events") {
    if (!user.org_id) return { sql: "1=0", params: [] };
    if (
      ["branch_admin", "event_manager"].includes(user.role) &&
      user.branch_ids?.length
    ) {
      return {
        sql:
          "`branch_id` IN (" + user.branch_ids.map(() => "?").join(", ") + ")",
        params: user.branch_ids,
      };
    }
    if (user.role === "org_admin")
      return {
        sql: "`church_id` IN (SELECT id FROM churches WHERE org_id = ?)",
        params: [user.org_id],
      };
    return user.church_id
      ? { sql: "`church_id` = ?", params: [user.church_id] }
      : { sql: "1=0", params: [] };
  }
  if (
    table === "event_program_items" ||
    table === "event_volunteer_assignments"
  ) {
    if (!user.org_id) return { sql: "1=0", params: [] };
    const eventScope =
      "EXISTS (SELECT 1 FROM church_events scoped_event WHERE scoped_event.id = " +
      table +
      ".event_id";
    if (["branch_admin", "event_manager"].includes(user.role)) {
      const ids = user.branch_ids || [];
      if (ids.length)
        return {
          sql: `${eventScope} AND scoped_event.branch_id IN (${ids.map(() => "?").join(", ")}))`,
          params: ids,
        };
      return user.church_id
        ? {
            sql: `${eventScope} AND scoped_event.church_id = ? AND scoped_event.branch_id IS NULL)`,
            params: [user.church_id],
          }
        : { sql: "1=0", params: [] };
    }
    if (user.role === "org_admin")
      return {
        sql: `${eventScope} AND scoped_event.church_id IN (SELECT id FROM churches WHERE org_id = ?))`,
        params: [user.org_id],
      };
    return user.church_id
      ? {
          sql: `${eventScope} AND scoped_event.church_id = ?)`,
          params: [user.church_id],
        }
      : { sql: "1=0", params: [] };
  }
  if (table === "event_registrations") {
    if (!user.org_id && !user.church_id) return { sql: "1=0", params: [] };
    if (user.role === "church_member")
      return { sql: "`created_by` = ?", params: [user.id] };
    const eventScope =
      "EXISTS (SELECT 1 FROM church_events scoped_event WHERE scoped_event.id = event_registrations.event_id";
    if (["branch_admin", "event_manager"].includes(user.role)) {
      const ids = user.branch_ids || [];
      if (ids.length)
        return {
          sql: `${eventScope} AND scoped_event.branch_id IN (${ids.map(() => "?").join(", ")}))`,
          params: ids,
        };
      return user.church_id
        ? {
            sql: `${eventScope} AND scoped_event.church_id = ? AND scoped_event.branch_id IS NULL)`,
            params: [user.church_id],
          }
        : { sql: "1=0", params: [] };
    }
    if (user.role === "org_admin")
      return {
        sql: `${eventScope} AND scoped_event.church_id IN (SELECT id FROM churches WHERE org_id = ?))`,
        params: [user.org_id],
      };
    return user.church_id
      ? {
          sql: `${eventScope} AND scoped_event.church_id = ?)`,
          params: [user.church_id],
        }
      : { sql: "1=0", params: [] };
  }
  if (table === "giving_categories" || table === "giving_records") {
    if (!user.org_id) return { sql: "1=0", params: [] };
    if (user.role === "branch_admin" && table === "giving_records") {
      const ids = user.branch_ids || [];
      return ids.length
        ? {
            sql: "`branch_id` IN (" + ids.map(() => "?").join(", ") + ")",
            params: ids,
          }
        : {
            sql: user.church_id
              ? "`church_id` = ? AND `branch_id` IS NULL"
              : "1=0",
            params: user.church_id ? [user.church_id] : [],
          };
    }
    if (user.role === "org_admin")
      return {
        sql: "`church_id` IN (SELECT id FROM churches WHERE org_id = ?)",
        params: [user.org_id],
      };
    return user.church_id
      ? { sql: "`church_id` = ?", params: [user.church_id] }
      : { sql: "1=0", params: [] };
  }
  if (
    ["finance_accounts", "finance_transactions", "finance_budgets"].includes(
      table,
    )
  ) {
    if (!user.org_id) return { sql: "1=0", params: [] };
    if (user.role === "branch_admin") {
      const ids = user.branch_ids || [];
      return ids.length
        ? {
            sql: "`branch_id` IN (" + ids.map(() => "?").join(", ") + ")",
            params: ids,
          }
        : {
            sql: user.church_id
              ? "`church_id` = ? AND `branch_id` IS NULL"
              : "1=0",
            params: user.church_id ? [user.church_id] : [],
          };
    }
    if (user.role === "org_admin")
      return {
        sql: "`church_id` IN (SELECT id FROM churches WHERE org_id = ?)",
        params: [user.org_id],
      };
    return user.church_id
      ? { sql: "`church_id` = ?", params: [user.church_id] }
      : { sql: "1=0", params: [] };
  }
  if (table === "member_requests") {
    if (!user.org_id && !user.church_id) return { sql: "1=0", params: [] };
    if (user.role === "church_member")
      return { sql: "`requester_user_id` = ?", params: [user.id] };
    if (user.role === "branch_admin") {
      const ids = user.branch_ids || [];
      return ids.length
        ? {
            sql: "`branch_id` IN (" + ids.map(() => "?").join(", ") + ")",
            params: ids,
          }
        : {
            sql: user.church_id
              ? "`church_id` = ? AND `branch_id` IS NULL"
              : "1=0",
            params: user.church_id ? [user.church_id] : [],
          };
    }
    if (user.role === "org_admin")
      return {
        sql: "`church_id` IN (SELECT id FROM churches WHERE org_id = ?)",
        params: [user.org_id],
      };
    return user.church_id
      ? { sql: "`church_id` = ?", params: [user.church_id] }
      : { sql: "1=0", params: [] };
  }
  if (table === "notifications")
    return { sql: "`recipient_user_id` = ?", params: [user.id] };
  if (table === "church_facilities" || table === "church_assets") {
    if (!user.org_id) return { sql: "1=0", params: [] };
    if (user.role === "branch_admin") {
      const ids = user.branch_ids || [];
      return ids.length
        ? {
            sql: "`branch_id` IN (" + ids.map(() => "?").join(", ") + ")",
            params: ids,
          }
        : {
            sql: user.church_id
              ? "`church_id` = ? AND `branch_id` IS NULL"
              : "1=0",
            params: user.church_id ? [user.church_id] : [],
          };
    }
    if (user.role === "org_admin")
      return {
        sql: "`church_id` IN (SELECT id FROM churches WHERE org_id = ?)",
        params: [user.org_id],
      };
    return user.church_id
      ? { sql: "`church_id` = ?", params: [user.church_id] }
      : { sql: "1=0", params: [] };
  }
  if (table === "asset_maintenance") {
    if (!user.org_id) return { sql: "1=0", params: [] };
    const assetScope =
      "EXISTS (SELECT 1 FROM church_assets scoped_asset WHERE scoped_asset.id = asset_maintenance.asset_id";
    if (user.role === "branch_admin") {
      const ids = user.branch_ids || [];
      if (ids.length)
        return {
          sql: `${assetScope} AND scoped_asset.branch_id IN (${ids.map(() => "?").join(", ")}))`,
          params: ids,
        };
      return user.church_id
        ? {
            sql: `${assetScope} AND scoped_asset.church_id = ? AND scoped_asset.branch_id IS NULL)`,
            params: [user.church_id],
          }
        : { sql: "1=0", params: [] };
    }
    if (user.role === "org_admin")
      return {
        sql: `${assetScope} AND scoped_asset.church_id IN (SELECT id FROM churches WHERE org_id = ?))`,
        params: [user.org_id],
      };
    return user.church_id
      ? {
          sql: `${assetScope} AND scoped_asset.church_id = ?)`,
          params: [user.church_id],
        }
      : { sql: "1=0", params: [] };
  }
  if (table === "attendance_sessions") {
    if (!user.org_id) return { sql: "1=0", params: [] };
    if (["branch_admin", "event_manager"].includes(user.role)) {
      const ids = user.branch_ids || [];
      return ids.length
        ? {
            sql: "`branch_id` IN (" + ids.map(() => "?").join(", ") + ")",
            params: ids,
          }
        : {
            sql: user.church_id
              ? "`church_id` = ? AND `branch_id` IS NULL"
              : "1=0",
            params: user.church_id ? [user.church_id] : [],
          };
    }
    if (user.role === "org_admin")
      return {
        sql: "`church_id` IN (SELECT id FROM churches WHERE org_id = ?)",
        params: [user.org_id],
      };
    return user.church_id
      ? { sql: "`church_id` = ?", params: [user.church_id] }
      : { sql: "1=0", params: [] };
  }
  if (table === "attendance_entries") {
    if (!user.org_id) return { sql: "1=0", params: [] };
    const sessionScope =
      "EXISTS (SELECT 1 FROM attendance_sessions scoped_session WHERE scoped_session.id = attendance_entries.session_id";
    if (["branch_admin", "event_manager"].includes(user.role)) {
      const ids = user.branch_ids || [];
      if (ids.length)
        return {
          sql: `${sessionScope} AND scoped_session.branch_id IN (${ids.map(() => "?").join(", ")}))`,
          params: ids,
        };
      return user.church_id
        ? {
            sql: `${sessionScope} AND scoped_session.church_id = ? AND scoped_session.branch_id IS NULL)`,
            params: [user.church_id],
          }
        : { sql: "1=0", params: [] };
    }
    if (user.role === "org_admin")
      return {
        sql: `${sessionScope} AND scoped_session.church_id IN (SELECT id FROM churches WHERE org_id = ?))`,
        params: [user.org_id],
      };
    return user.church_id
      ? {
          sql: `${sessionScope} AND scoped_session.church_id = ?)`,
          params: [user.church_id],
        }
      : { sql: "1=0", params: [] };
  }
  if (table === "discipleship_tracks" || table === "pastoral_care_cases") {
    if (!user.org_id) return { sql: "1=0", params: [] };
    if (user.role === "branch_admin") {
      const ids = user.branch_ids || [];
      return ids.length
        ? {
            sql: "`branch_id` IN (" + ids.map(() => "?").join(", ") + ")",
            params: ids,
          }
        : {
            sql: user.church_id
              ? "`church_id` = ? AND `branch_id` IS NULL"
              : "1=0",
            params: user.church_id ? [user.church_id] : [],
          };
    }
    if (user.role === "org_admin")
      return {
        sql: "`church_id` IN (SELECT id FROM churches WHERE org_id = ?)",
        params: [user.org_id],
      };
    return user.church_id
      ? { sql: "`church_id` = ?", params: [user.church_id] }
      : { sql: "1=0", params: [] };
  }
  if (table === "discipleship_enrollments") {
    if (!user.org_id) return { sql: "1=0", params: [] };
    const trackScope =
      "EXISTS (SELECT 1 FROM discipleship_tracks scoped_track WHERE scoped_track.id = discipleship_enrollments.track_id";
    if (user.role === "branch_admin") {
      const ids = user.branch_ids || [];
      if (ids.length)
        return {
          sql: `${trackScope} AND scoped_track.branch_id IN (${ids.map(() => "?").join(", ")}))`,
          params: ids,
        };
      return user.church_id
        ? {
            sql: `${trackScope} AND scoped_track.church_id = ? AND scoped_track.branch_id IS NULL)`,
            params: [user.church_id],
          }
        : { sql: "1=0", params: [] };
    }
    if (user.role === "org_admin")
      return {
        sql: `${trackScope} AND scoped_track.church_id IN (SELECT id FROM churches WHERE org_id = ?))`,
        params: [user.org_id],
      };
    return user.church_id
      ? {
          sql: `${trackScope} AND scoped_track.church_id = ?)`,
          params: [user.church_id],
        }
      : { sql: "1=0", params: [] };
  }
  if (table === "church_announcements") {
    if (!user.org_id) return { sql: "1=0", params: [] };
    if (user.role === "branch_admin" && user.branch_ids?.length)
      return {
        sql:
          "`branch_id` IN (" + user.branch_ids.map(() => "?").join(", ") + ")",
        params: user.branch_ids,
      };
    if (user.role === "org_admin")
      return {
        sql: "`church_id` IN (SELECT id FROM churches WHERE org_id = ?)",
        params: [user.org_id],
      };
    return user.church_id
      ? { sql: "`church_id` = ?", params: [user.church_id] }
      : { sql: "1=0", params: [] };
  }
  if (table === "activity_logs") {
    if (!user.org_id) return { sql: "1=0", params: [] };
    if (user.role === "org_admin")
      return {
        sql: "`church_id` IN (SELECT id FROM churches WHERE org_id = ?)",
        params: [user.org_id],
      };
    return user.church_id
      ? { sql: "`church_id` = ?", params: [user.church_id] }
      : { sql: "1=0", params: [] };
  }
  if (
    [
      "churches",
      "church_branches",
      "church_memberships",
      "church_subscriptions",
      "church_usage_counters",
      "activity_logs",
    ].includes(table)
  ) {
    if (!user.org_id) return { sql: "1=0", params: [] };
    if (
      ["branch_admin", "event_manager"].includes(user.role) &&
      table === "church_branches"
    ) {
      const ids = user.branch_ids || [];
      return ids.length
        ? { sql: `id IN (${ids.map(() => "?").join(", ")})`, params: ids }
        : { sql: "1=0", params: [] };
    }
    if (user.role === "branch_admin" && table === "church_memberships") {
      const ids = user.branch_ids || [];
      return ids.length
        ? {
            sql: `branch_id IN (${ids.map(() => "?").join(", ")})`,
            params: ids,
          }
        : { sql: "1=0", params: [] };
    }
    if (
      ["branch_admin", "event_manager"].includes(user.role) &&
      table === "churches"
    )
      return user.church_id
        ? { sql: "`id` = ?", params: [user.church_id] }
        : { sql: "1=0", params: [] };
    return {
      sql:
        table === "churches"
          ? "`org_id` = ?"
          : "`church_id` IN (SELECT id FROM churches WHERE org_id = ?)",
      params: [user.org_id],
    };
  }
  if (table === "live_sessions" || table === "sermons")
    return user.church_id
      ? user.branch_ids?.length &&
        !["org_admin", "church_admin"].includes(user.role)
        ? {
            sql:
              "`church_id` = ? AND `branch_id` IN (" +
              user.branch_ids.map(() => "?").join(", ") +
              ")",
            params: [user.church_id, ...user.branch_ids],
          }
        : { sql: "`church_id` = ?", params: [user.church_id] }
      : { sql: "1=0", params: [] };
  if (
    [
      "sermon_media",
      "sermon_transcripts",
      "sermon_processing_jobs",
      "sermon_ai_outputs",
    ].includes(table)
  ) {
    const childScope =
      "EXISTS (SELECT 1 FROM sermons scoped_sermon WHERE scoped_sermon.id = `" +
      table +
      "`.`sermon_id`";
    if (user.role === "org_admin")
      return {
        sql: `${childScope} AND scoped_sermon.church_id IN (SELECT id FROM churches WHERE org_id = ?))`,
        params: [user.org_id],
      };
    if (user.role === "branch_admin" && user.branch_ids?.length)
      return {
        sql: `${childScope} AND scoped_sermon.church_id = ? AND scoped_sermon.branch_id IN (${user.branch_ids.map(() => "?").join(", ")}))`,
        params: [user.church_id, ...user.branch_ids],
      };
    return user.church_id
      ? {
          sql: `${childScope} AND scoped_sermon.church_id = ? AND (scoped_sermon.branch_id IS NULL OR scoped_sermon.branch_id IN (SELECT branch_id FROM church_memberships WHERE user_id = ? AND status = 'active')))`,
          params: [user.church_id, user.id],
        }
      : { sql: "1=0", params: [] };
  }
  if (table === "sermon_verses")
    return user.church_id
      ? user.branch_ids?.length &&
        !["org_admin", "church_admin"].includes(user.role)
        ? {
            sql:
              "EXISTS (SELECT 1 FROM sermons scoped_sermon WHERE scoped_sermon.id = sermon_verses.sermon_id AND scoped_sermon.church_id = ? AND scoped_sermon.branch_id IN (" +
              user.branch_ids.map(() => "?").join(", ") +
              "))",
            params: [user.church_id, ...user.branch_ids],
          }
        : {
            sql: "EXISTS (SELECT 1 FROM sermons scoped_sermon WHERE scoped_sermon.id = sermon_verses.sermon_id AND scoped_sermon.church_id = ?)",
            params: [user.church_id],
          }
      : { sql: "1=0", params: [] };
  if (
    [
      "permissions",
      "role_permissions",
      "user_permissions",
      "subscription_plans",
      "subscription_events",
    ].includes(table)
  ) {
    if (table === "subscription_plans") return { sql: "1=1", params: [] };
    throw Object.assign(new Error("Insufficient permissions"), { status: 403 });
  }
  return { sql: "1=0", params: [] };
}

function workspaceRestriction(table, workspace) {
  if (!workspace || workspace.type === "platform") return null;
  const columns = TABLE_COLUMNS[table] || [];
  const organisationId = workspace.organisation_id;
  const churchId = workspace.church_id;
  const branchId = workspace.branch_id;
  if (workspace.type === "organisation") {
    if (table === "organizations")
      return { sql: "`id` = ?", params: [organisationId] };
    if (table === "churches")
      return { sql: "`org_id` = ?", params: [organisationId] };
    if (table === "profiles")
      return { sql: "`org_id` = ?", params: [organisationId] };
    if (columns.includes("organisation_id"))
      return { sql: "`organisation_id` = ?", params: [organisationId] };
    if (columns.includes("church_id"))
      return {
        sql: "`church_id` IN (SELECT id FROM churches WHERE org_id = ?)",
        params: [organisationId],
      };
    if (columns.includes("org_id"))
      return { sql: "`org_id` = ?", params: [organisationId] };
  }
  if (workspace.type === "church") {
    if (table === "organizations")
      return { sql: "`id` = ?", params: [organisationId] };
    if (table === "churches") return { sql: "`id` = ?", params: [churchId] };
    if (table === "profiles")
      return { sql: "`church_id` = ?", params: [churchId] };
    if (columns.includes("church_id"))
      return { sql: "`church_id` = ?", params: [churchId] };
  }
  if (workspace.type === "branch") {
    if (table === "organizations")
      return { sql: "`id` = ?", params: [organisationId] };
    if (table === "churches") return { sql: "`id` = ?", params: [churchId] };
    if (table === "profiles")
      return { sql: "`church_id` = ?", params: [churchId] };
    if (columns.includes("branch_id"))
      return { sql: "`branch_id` = ?", params: [branchId] };
    if (columns.includes("church_id"))
      return { sql: "`church_id` = ?", params: [churchId] };
  }
  return null;
}

function scopeFor(table, user, method) {
  if (user?.workspace_read_only && method !== "select")
    throw Object.assign(
      new Error(
        "The selected tenant workspace is read-only for platform support",
      ),
      { status: 403, code: "WORKSPACE_READ_ONLY" },
    );
  const base = baseScopeFor(table, user, method);
  const restriction = workspaceRestriction(table, user?.active_workspace);
  if (!restriction) return base;
  return {
    sql: `(${base.sql}) AND (${restriction.sql})`,
    params: [...base.params, ...restriction.params],
  };
}

function appendWhere(clauses, params, scope) {
  const all = [...clauses, scope.sql];
  return {
    sql: all.length ? ` WHERE ${all.join(" AND ")}` : "",
    params: [...params, ...scope.params],
  };
}

function normalizeRow(row) {
  for (const [key, value] of Object.entries(row)) {
    if (
      typeof value === "string" &&
      ["verses", "limits_json", "payload_json", "metadata_json"].includes(key)
    ) {
      try {
        row[key] = JSON.parse(value);
      } catch {
        /* keep plain text */
      }
    }
  }
  return row;
}

async function queryRows(req, table, body) {
  const scope = scopeFor(table, req.user, "select");
  const { clauses, params } = filtersFor(body, table);
  const where = appendWhere(clauses, params, scope);
  const requested = body.columns || "*";
  let select = String(requested).includes("sermon_verses(count)")
    ? null
    : publicColumns(table, requested);
  let from = `\`${table}\``;
  let groupBy = "";

  if (
    table === "sermons" &&
    String(requested).includes("sermon_verses(count)")
  ) {
    select = `s.*, JSON_ARRAY(JSON_OBJECT('count', COUNT(sv.id))) AS sermon_verses`;
    from = "`sermons` s LEFT JOIN `sermon_verses` sv ON sv.sermon_id = s.id";
    groupBy = " GROUP BY s.id";
  }

  const order = (body.orders || [])
    .map((item) => {
      if (!TABLE_COLUMNS[table].includes(item.column))
        throw new Error("Unsupported order column");
      return `\`${item.column}\` ${item.ascending === false ? "DESC" : "ASC"}`;
    })
    .join(", ");
  const limit = Number.isInteger(body.limit)
    ? Math.max(0, Math.min(body.limit, 500))
    : 500;
  const offset = Number.isInteger(body.offset) ? Math.max(0, body.offset) : 0;
  const sql = `SELECT ${select} FROM ${from}${where.sql}${groupBy}${order ? ` ORDER BY ${order}` : ""} LIMIT ${limit} OFFSET ${offset}`;
  const [rows] = await db().execute(sql, where.params);
  return rows.map(normalizeRow);
}

async function countRows(req, table, body) {
  const scope = scopeFor(table, req.user, "select");
  const { clauses, params } = filtersFor(body, table);
  const where = appendWhere(clauses, params, scope);
  const [rows] = await db().execute(
    `SELECT COUNT(*) AS count FROM \`${table}\`${where.sql}`,
    where.params,
  );
  return Number(rows[0]?.count || 0);
}

const MEMBER_STATUSES = new Set(["active", "visitor", "inactive"]);

async function validateMemberPayload(
  row,
  fallbackChurchId = null,
  user = null,
) {
  const churchId = row.church_id || fallbackChurchId;
  if (!churchId)
    throw Object.assign(new Error("A church is required for every member"), {
      status: 400,
    });
  if (
    row.status !== undefined &&
    row.status !== null &&
    !MEMBER_STATUSES.has(String(row.status))
  ) {
    throw Object.assign(new Error("Invalid member status"), { status: 400 });
  }
  if (user?.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [churchId, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("The selected church is outside your organization"),
        { status: 403 },
      );
  } else if (user?.role === "branch_admin") {
    const ids = user.branch_ids || [];
    if (!row.branch_id || !ids.includes(row.branch_id))
      throw Object.assign(
        new Error("A member must be assigned to one of your branches"),
        { status: 403 },
      );
  } else if (user?.role !== "super_admin" && user?.church_id !== churchId) {
    throw Object.assign(
      new Error("The selected church is outside your access scope"),
      { status: 403 },
    );
  }
  if (row.branch_id) {
    const [branchRows] = await db().execute(
      "SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
      [row.branch_id, churchId],
    );
    if (!branchRows[0])
      throw Object.assign(
        new Error("The selected branch does not belong to this church"),
        { status: 400 },
      );
  }
}

const COMMUNITY_GROUP_TYPES = new Set([
  "department",
  "ministry",
  "small_group",
  "team",
  "other",
]);
const COMMUNITY_STATUSES = new Set(["active", "inactive"]);

async function validateCommunityParentPayload(row, table, user) {
  const churchId = row.church_id;
  if (!churchId)
    throw Object.assign(new Error("A church is required"), { status: 400 });
  if (row.name !== undefined && !String(row.name || "").trim())
    throw Object.assign(new Error("A name is required"), { status: 400 });
  if (table === "member_families") {
    if (row.status !== undefined && !["active", "archived"].includes(String(row.status)))
      throw Object.assign(new Error("Invalid family status"), { status: 400 });
    for (const field of ["declared_adults", "declared_children", "declared_dependants"]) {
      if (row[field] !== undefined && row[field] !== null && (!Number.isInteger(Number(row[field])) || Number(row[field]) < 0))
        throw Object.assign(new Error(`${field} must be a non-negative whole number`), { status: 400 });
    }
    if (row.primary_contact_member_id) {
      const [contactRows] = await db().execute(
        "SELECT id FROM church_members WHERE id = ? AND church_id = ? LIMIT 1",
        [row.primary_contact_member_id, churchId],
      );
      if (!contactRows[0])
        throw Object.assign(new Error("The primary contact must belong to the selected church"), { status: 400 });
    }
  }
  if (table === "church_groups") {
    if (
      row.group_type !== undefined &&
      !COMMUNITY_GROUP_TYPES.has(String(row.group_type))
    )
      throw Object.assign(new Error("Invalid group type"), { status: 400 });
    if (row.status !== undefined && !COMMUNITY_STATUSES.has(String(row.status)))
      throw Object.assign(new Error("Invalid group status"), { status: 400 });
  }
  if (user?.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [churchId, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("The selected church is outside your organization"),
        { status: 403 },
      );
  } else if (user?.role === "branch_admin") {
    const ids = user.branch_ids || [];
    if (!row.branch_id || !ids.includes(row.branch_id))
      throw Object.assign(
        new Error("This record must be assigned to one of your branches"),
        { status: 403 },
      );
  } else if (user?.role !== "super_admin" && user?.church_id !== churchId) {
    throw Object.assign(
      new Error("The selected church is outside your access scope"),
      { status: 403 },
    );
  }
  if (row.branch_id) {
    const [branchRows] = await db().execute(
      "SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
      [row.branch_id, churchId],
    );
    if (!branchRows[0])
      throw Object.assign(
        new Error("The selected branch does not belong to this church"),
        { status: 400 },
      );
  }
  if (table === "church_groups" && row.leader_member_id) {
    const [leaderRows] = await db().execute(
      "SELECT id FROM church_members WHERE id = ? AND church_id = ? LIMIT 1",
      [row.leader_member_id, churchId],
    );
    if (!leaderRows[0])
      throw Object.assign(
        new Error("The group leader must belong to the selected church"),
        { status: 400 },
      );
  }
}

async function validateCommunityLinkPayload(row, table, user) {
  const isFamily = table === "member_family_members";
  const parentTable = isFamily ? "member_families" : "church_groups";
  const parentColumn = isFamily ? "family_id" : "group_id";
  const [parentRows] = await db().execute(
    `SELECT church_id, branch_id FROM ${parentTable} WHERE id = ? LIMIT 1`,
    [row[parentColumn]],
  );
  const [memberRows] = await db().execute(
    "SELECT church_id FROM church_members WHERE id = ? LIMIT 1",
    [row.member_id],
  );
  const parent = parentRows[0];
  const member = memberRows[0];
  if (!parent || !member)
    throw Object.assign(
      new Error("The selected group or member does not exist"),
      { status: 400 },
    );
  if (parent.church_id !== member.church_id)
    throw Object.assign(
      new Error("The member must belong to the same church"),
      { status: 400 },
    );
  if (user?.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [parent.church_id, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("The selected record is outside your organization"),
        { status: 403 },
      );
  } else if (
    user?.role === "branch_admin" &&
    !user.branch_ids?.includes(parent.branch_id)
  ) {
    throw Object.assign(
      new Error("The selected record is outside your branch access"),
      { status: 403 },
    );
  } else if (
    user?.role !== "super_admin" &&
    user?.church_id !== parent.church_id
  ) {
    throw Object.assign(
      new Error("The selected record is outside your church access"),
      { status: 403 },
    );
  }
  if (
    !isFamily &&
    row.status !== undefined &&
    !COMMUNITY_STATUSES.has(String(row.status))
  )
    throw Object.assign(new Error("Invalid group membership status"), {
      status: 400,
    });
}

const ATTENDANCE_STATUSES = new Set(["present", "absent", "excused"]);
const FOLLOW_UP_STATUSES = new Set(["new", "contacted", "connected", "closed"]);

async function validateAttendanceSessionPayload(row, user) {
  if (!row.church_id)
    throw Object.assign(new Error("A church is required"), { status: 400 });
  if (!row.session_date)
    throw Object.assign(new Error("An attendance date is required"), {
      status: 400,
    });
  if (!String(row.service_name || "").trim())
    throw Object.assign(new Error("A service name is required"), {
      status: 400,
    });
  if (user?.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [row.church_id, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("The selected church is outside your organization"),
        { status: 403 },
      );
  } else if (["branch_admin", "event_manager"].includes(user?.role)) {
    const ids = user.branch_ids || [];
    if (ids.length && (!row.branch_id || !ids.includes(row.branch_id)))
      throw Object.assign(
        new Error(
          "This attendance session must be assigned to one of your branches",
        ),
        { status: 403 },
      );
    if (!ids.length && user.church_id !== row.church_id)
      throw Object.assign(
        new Error("The selected church is outside your access scope"),
        { status: 403 },
      );
  } else if (
    user?.role !== "super_admin" &&
    user?.church_id !== row.church_id
  ) {
    throw Object.assign(
      new Error("The selected church is outside your access scope"),
      { status: 403 },
    );
  }
  if (row.branch_id) {
    const [branchRows] = await db().execute(
      "SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
      [row.branch_id, row.church_id],
    );
    if (!branchRows[0])
      throw Object.assign(
        new Error("The selected branch does not belong to this church"),
        { status: 400 },
      );
  }
  if (row.event_id) {
    const [eventRows] = await db().execute(
      "SELECT id FROM church_events WHERE id = ? AND church_id = ? LIMIT 1",
      [row.event_id, row.church_id],
    );
    if (!eventRows[0])
      throw Object.assign(
        new Error("The selected event does not belong to this church"),
        { status: 400 },
      );
  }
}

async function validateAttendanceEntryPayload(row, user) {
  if (!row.session_id)
    throw Object.assign(new Error("An attendance session is required"), {
      status: 400,
    });
  const [sessionRows] = await db().execute(
    "SELECT church_id, branch_id FROM attendance_sessions WHERE id = ? LIMIT 1",
    [row.session_id],
  );
  const session = sessionRows[0];
  if (!session)
    throw Object.assign(
      new Error("The selected attendance session does not exist"),
      { status: 400 },
    );
  if (!row.member_id && !String(row.visitor_name || "").trim())
    throw Object.assign(new Error("Select a member or enter a visitor name"), {
      status: 400,
    });
  if (
    row.attendance_status !== undefined &&
    !ATTENDANCE_STATUSES.has(String(row.attendance_status))
  )
    throw Object.assign(new Error("Invalid attendance status"), {
      status: 400,
    });
  if (
    row.follow_up_status !== undefined &&
    !FOLLOW_UP_STATUSES.has(String(row.follow_up_status))
  )
    throw Object.assign(new Error("Invalid follow-up status"), { status: 400 });
  if (row.member_id) {
    const [memberRows] = await db().execute(
      "SELECT id FROM church_members WHERE id = ? AND church_id = ? LIMIT 1",
      [row.member_id, session.church_id],
    );
    if (!memberRows[0])
      throw Object.assign(
        new Error("The selected member does not belong to this church"),
        { status: 400 },
      );
  }
  if (user?.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [session.church_id, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("The selected session is outside your organization"),
        { status: 403 },
      );
  } else if (
    ["branch_admin", "event_manager"].includes(user?.role) &&
    user.branch_ids?.length &&
    !user.branch_ids.includes(session.branch_id)
  ) {
    throw Object.assign(
      new Error("The selected session is outside your branch access"),
      { status: 403 },
    );
  } else if (
    user?.role !== "super_admin" &&
    user?.church_id !== session.church_id
  ) {
    throw Object.assign(
      new Error("The selected session is outside your church access"),
      { status: 403 },
    );
  }
}

const TRACK_CATEGORIES = new Set([
  "new_believer",
  "training",
  "leadership",
  "other",
]);
const TRACK_STATUSES = new Set(["active", "inactive"]);
const ENROLLMENT_STATUSES = new Set([
  "enrolled",
  "in_progress",
  "completed",
  "paused",
  "withdrawn",
]);
const CARE_TYPES = new Set([
  "counselling",
  "visitation",
  "prayer",
  "benevolence",
  "discipline",
  "other",
]);
const CARE_PRIORITIES = new Set(["low", "normal", "high", "urgent"]);
const CARE_STATUSES = new Set(["open", "in_progress", "resolved", "closed"]);

async function validateDiscipleshipTrackPayload(row, user) {
  if (!row.church_id)
    throw Object.assign(new Error("A church is required"), { status: 400 });
  if (row.name !== undefined && !String(row.name || "").trim())
    throw Object.assign(new Error("A track name is required"), { status: 400 });
  if (row.category !== undefined && !TRACK_CATEGORIES.has(String(row.category)))
    throw Object.assign(new Error("Invalid discipleship category"), {
      status: 400,
    });
  if (row.status !== undefined && !TRACK_STATUSES.has(String(row.status)))
    throw Object.assign(new Error("Invalid track status"), { status: 400 });
  if (
    row.duration_weeks !== undefined &&
    row.duration_weeks !== null &&
    (Number(row.duration_weeks) < 0 ||
      !Number.isInteger(Number(row.duration_weeks)))
  )
    throw Object.assign(new Error("Duration must be a whole number of weeks"), {
      status: 400,
    });
  if (user?.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [row.church_id, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("The selected church is outside your organization"),
        { status: 403 },
      );
  } else if (user?.role === "branch_admin") {
    if (!row.branch_id || !user.branch_ids?.includes(row.branch_id))
      throw Object.assign(
        new Error("This track must be assigned to one of your branches"),
        { status: 403 },
      );
  } else if (user?.role !== "super_admin" && user?.church_id !== row.church_id)
    throw Object.assign(
      new Error("The selected church is outside your access scope"),
      { status: 403 },
    );
  if (row.branch_id) {
    const [branchRows] = await db().execute(
      "SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
      [row.branch_id, row.church_id],
    );
    if (!branchRows[0])
      throw Object.assign(
        new Error("The selected branch does not belong to this church"),
        { status: 400 },
      );
  }
}

async function validateDiscipleshipEnrollmentPayload(row, user) {
  const [trackRows] = await db().execute(
    "SELECT church_id, branch_id FROM discipleship_tracks WHERE id = ? LIMIT 1",
    [row.track_id],
  );
  const track = trackRows[0];
  if (!track)
    throw Object.assign(
      new Error("The selected discipleship track does not exist"),
      { status: 400 },
    );
  if (!row.member_id)
    throw Object.assign(new Error("A member is required"), { status: 400 });
  const [memberRows] = await db().execute(
    "SELECT id, church_id FROM church_members WHERE id = ? LIMIT 1",
    [row.member_id],
  );
  if (!memberRows[0] || memberRows[0].church_id !== track.church_id)
    throw Object.assign(
      new Error("The member must belong to the same church as the track"),
      { status: 400 },
    );
  if (row.mentor_member_id) {
    const [mentorRows] = await db().execute(
      "SELECT id FROM church_members WHERE id = ? AND church_id = ? LIMIT 1",
      [row.mentor_member_id, track.church_id],
    );
    if (!mentorRows[0])
      throw Object.assign(
        new Error("The mentor must belong to the same church"),
        { status: 400 },
      );
  }
  if (row.status !== undefined && !ENROLLMENT_STATUSES.has(String(row.status)))
    throw Object.assign(new Error("Invalid enrollment status"), {
      status: 400,
    });
  if (user?.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [track.church_id, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("The selected track is outside your organization"),
        { status: 403 },
      );
  } else if (
    user?.role === "branch_admin" &&
    user.branch_ids?.length &&
    !user.branch_ids.includes(track.branch_id)
  )
    throw Object.assign(
      new Error("The selected track is outside your branch access"),
      { status: 403 },
    );
  else if (user?.role !== "super_admin" && user?.church_id !== track.church_id)
    throw Object.assign(
      new Error("The selected track is outside your church access"),
      { status: 403 },
    );
}

async function validateCareCasePayload(row, user) {
  if (!row.church_id || !row.member_id)
    throw Object.assign(new Error("A church and member are required"), {
      status: 400,
    });
  if (!String(row.summary || "").trim())
    throw Object.assign(new Error("A care summary is required"), {
      status: 400,
    });
  if (row.case_type !== undefined && !CARE_TYPES.has(String(row.case_type)))
    throw Object.assign(new Error("Invalid care case type"), { status: 400 });
  if (row.priority !== undefined && !CARE_PRIORITIES.has(String(row.priority)))
    throw Object.assign(new Error("Invalid care priority"), { status: 400 });
  if (row.status !== undefined && !CARE_STATUSES.has(String(row.status)))
    throw Object.assign(new Error("Invalid care case status"), { status: 400 });
  const [memberRows] = await db().execute(
    "SELECT id FROM church_members WHERE id = ? AND church_id = ? LIMIT 1",
    [row.member_id, row.church_id],
  );
  if (!memberRows[0])
    throw Object.assign(
      new Error("The member does not belong to the selected church"),
      { status: 400 },
    );
  if (user?.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [row.church_id, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("The selected church is outside your organization"),
        { status: 403 },
      );
  } else if (user?.role === "branch_admin") {
    if (!row.branch_id || !user.branch_ids?.includes(row.branch_id))
      throw Object.assign(
        new Error("This care case must be assigned to one of your branches"),
        { status: 403 },
      );
  } else if (user?.role !== "super_admin" && user?.church_id !== row.church_id)
    throw Object.assign(
      new Error("The selected church is outside your access scope"),
      { status: 403 },
    );
  if (row.branch_id) {
    const [branchRows] = await db().execute(
      "SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
      [row.branch_id, row.church_id],
    );
    if (!branchRows[0])
      throw Object.assign(
        new Error("The selected branch does not belong to this church"),
        { status: 400 },
      );
  }
}

const EVENT_STATUSES = new Set([
  "draft",
  "scheduled",
  "completed",
  "cancelled",
]);
const EVENT_TYPES = new Set([
  "service",
  "meeting",
  "outreach",
  "conference",
  "other",
]);
const SERMON_STATUSES = new Set([
  "draft",
  "in_review",
  "published",
  "archived",
]);
const SERMON_CHILD_TABLES = new Set([
  "sermon_media",
  "sermon_transcripts",
  "sermon_processing_jobs",
  "sermon_ai_outputs",
]);
const SERMON_MEDIA_TYPES = new Set(["audio", "video", "document", "image"]);
const SERMON_MEDIA_STATUSES = new Set([
  "pending",
  "processing",
  "ready",
  "failed",
]);
const SERMON_PUBLICATION_STATUSES = new Set([
  "private",
  "published",
  "archived",
]);
const TRANSCRIPT_SOURCES = new Set(["manual", "local", "ai", "imported"]);
const TRANSCRIPT_STATUSES = new Set([
  "draft",
  "processing",
  "ready",
  "approved",
  "rejected",
]);
const SERMON_JOB_TYPES = new Set([
  "transcribe",
  "summarize",
  "outline",
  "key_points",
  "reference_extract",
]);
const SERMON_JOB_STATUSES = new Set([
  "queued",
  "processing",
  "completed",
  "failed",
]);
const AI_OUTPUT_TYPES = new Set([
  "summary",
  "outline",
  "key_points",
  "reference_candidates",
  "prayer",
  "announcements",
]);
const AI_OUTPUT_STATUSES = new Set(["draft", "approved", "rejected"]);

async function validateSermonPayload(row, user) {
  const status = String(row.status || "draft");
  if (!SERMON_STATUSES.has(status))
    throw Object.assign(new Error("Invalid sermon status"), { status: 400 });
  if (status !== "draft" && !(await hasPermission(user, "sermons.review"))) {
    throw Object.assign(new Error("Permission required: sermons.review"), {
      status: 403,
    });
  }
}

async function validateSermonChildPayload(row, table, user) {
  if (!row.sermon_id)
    throw Object.assign(new Error("A sermon is required"), { status: 400 });
  const [sermonRows] = await db().execute(
    "SELECT id, church_id, branch_id FROM sermons WHERE id = ? LIMIT 1",
    [row.sermon_id],
  );
  const sermon = sermonRows[0];
  if (!sermon)
    throw Object.assign(new Error("The selected sermon does not exist"), {
      status: 400,
    });
  row.church_id = row.church_id || sermon.church_id;
  if (row.church_id !== sermon.church_id)
    throw Object.assign(
      new Error("The record church must match the sermon church"),
      { status: 400 },
    );
  if (row.branch_id === undefined) row.branch_id = sermon.branch_id || null;
  if (user?.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [sermon.church_id, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("The sermon is outside your organization"),
        { status: 403 },
      );
  } else if (user?.role === "branch_admin" && user.branch_ids?.length) {
    if (!sermon.branch_id || !user.branch_ids.includes(sermon.branch_id))
      throw Object.assign(
        new Error("The sermon is outside your branch access"),
        { status: 403 },
      );
  } else if (
    user?.role !== "super_admin" &&
    user?.church_id !== sermon.church_id
  ) {
    throw Object.assign(new Error("The sermon is outside your church access"), {
      status: 403,
    });
  }
  if (table === "sermon_media") {
    if (!SERMON_MEDIA_TYPES.has(String(row.media_type || "audio")))
      throw Object.assign(new Error("Invalid sermon media type"), {
        status: 400,
      });
    if (!SERMON_MEDIA_STATUSES.has(String(row.processing_status || "pending")))
      throw Object.assign(new Error("Invalid media processing status"), {
        status: 400,
      });
    if (
      !SERMON_PUBLICATION_STATUSES.has(
        String(row.publication_status || "private"),
      )
    )
      throw Object.assign(new Error("Invalid media publication status"), {
        status: 400,
      });
    if (
      String(row.publication_status) === "published" &&
      !(await hasPermission(user, "sermons.review"))
    )
      throw Object.assign(new Error("Permission required: sermons.review"), {
        status: 403,
      });
    if (
      row.file_size_bytes !== undefined &&
      row.file_size_bytes !== null &&
      Number(row.file_size_bytes) < 0
    )
      throw Object.assign(new Error("File size cannot be negative"), {
        status: 400,
      });
  }
  if (table === "sermon_transcripts") {
    if (!String(row.transcript_text || "").trim())
      throw Object.assign(new Error("Transcript text is required"), {
        status: 400,
      });
    if (!TRANSCRIPT_SOURCES.has(String(row.source || "manual")))
      throw Object.assign(new Error("Invalid transcript source"), {
        status: 400,
      });
    if (!TRANSCRIPT_STATUSES.has(String(row.status || "draft")))
      throw Object.assign(new Error("Invalid transcript status"), {
        status: 400,
      });
    if (
      row.status &&
      ["approved", "rejected"].includes(String(row.status)) &&
      !(await hasPermission(user, "sermons.review"))
    )
      throw Object.assign(new Error("Permission required: sermons.review"), {
        status: 403,
      });
    if (row.media_id) {
      const [mediaRows] = await db().execute(
        "SELECT id FROM sermon_media WHERE id = ? AND sermon_id = ? LIMIT 1",
        [row.media_id, row.sermon_id],
      );
      if (!mediaRows[0])
        throw Object.assign(
          new Error("The selected media does not belong to this sermon"),
          { status: 400 },
        );
    }
  }
  if (table === "sermon_processing_jobs") {
    if (!SERMON_JOB_TYPES.has(String(row.job_type || "")))
      throw Object.assign(new Error("Invalid sermon processing job type"), {
        status: 400,
      });
    if (row.status && !SERMON_JOB_STATUSES.has(String(row.status)))
      throw Object.assign(new Error("Invalid sermon processing status"), {
        status: 400,
      });
    if (row.transcript_id) {
      const [transcriptRows] = await db().execute(
        "SELECT id FROM sermon_transcripts WHERE id = ? AND sermon_id = ? LIMIT 1",
        [row.transcript_id, row.sermon_id],
      );
      if (!transcriptRows[0])
        throw Object.assign(
          new Error("The selected transcript does not belong to this sermon"),
          { status: 400 },
        );
    }
  }
  if (table === "sermon_ai_outputs") {
    if (!AI_OUTPUT_TYPES.has(String(row.output_type || "")))
      throw Object.assign(new Error("Invalid sermon output type"), {
        status: 400,
      });
    if (!String(row.content || "").trim())
      throw Object.assign(new Error("Output content is required"), {
        status: 400,
      });
    if (row.status && !AI_OUTPUT_STATUSES.has(String(row.status)))
      throw Object.assign(new Error("Invalid output approval status"), {
        status: 400,
      });
    if (
      row.status &&
      ["approved", "rejected"].includes(String(row.status)) &&
      !(await hasPermission(user, "sermons.review"))
    )
      throw Object.assign(new Error("Permission required: sermons.review"), {
        status: 403,
      });
  }
  return sermon;
}

async function validateEventPayload(row, fallbackChurchId = null, user = null) {
  const churchId = row.church_id || fallbackChurchId;
  if (!churchId)
    throw Object.assign(new Error("A church is required for every event"), {
      status: 400,
    });
  if (!row.title || !String(row.title).trim())
    throw Object.assign(new Error("An event title is required"), {
      status: 400,
    });
  if (!row.starts_at)
    throw Object.assign(new Error("An event start time is required"), {
      status: 400,
    });
  if (
    row.status !== undefined &&
    row.status !== null &&
    !EVENT_STATUSES.has(String(row.status))
  )
    throw Object.assign(new Error("Invalid event status"), { status: 400 });
  if (
    row.event_type !== undefined &&
    row.event_type !== null &&
    !EVENT_TYPES.has(String(row.event_type))
  )
    throw Object.assign(new Error("Invalid event type"), { status: 400 });
  if (
    row.registration_capacity !== undefined &&
    row.registration_capacity !== null &&
    row.registration_capacity !== "" &&
    (Number(row.registration_capacity) < 1 ||
      !Number.isInteger(Number(row.registration_capacity)))
  )
    throw Object.assign(
      new Error(
        "Registration capacity must be a whole number greater than zero",
      ),
      { status: 400 },
    );
  if (user?.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [churchId, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("The selected church is outside your organization"),
        { status: 403 },
      );
  } else if (user?.role === "branch_admin" || user?.role === "event_manager") {
    const ids = user.branch_ids || [];
    if (ids.length && (!row.branch_id || !ids.includes(row.branch_id)))
      throw Object.assign(
        new Error("This event must be assigned to one of your branches"),
        { status: 403 },
      );
    if (!ids.length && user.church_id !== churchId)
      throw Object.assign(
        new Error("The selected church is outside your access scope"),
        { status: 403 },
      );
  } else if (user?.role !== "super_admin" && user?.church_id !== churchId) {
    throw Object.assign(
      new Error("The selected church is outside your access scope"),
      { status: 403 },
    );
  }
  if (row.branch_id) {
    const [branchRows] = await db().execute(
      "SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
      [row.branch_id, churchId],
    );
    if (!branchRows[0])
      throw Object.assign(
        new Error("The selected branch does not belong to this church"),
        { status: 400 },
      );
  }
}

const PROGRAM_TYPES = new Set([
  "welcome",
  "worship",
  "song",
  "scripture",
  "sermon",
  "announcement",
  "offering",
  "prayer",
  "media",
  "other",
]);
const PROGRAM_STATUSES = new Set(["planned", "ready", "completed", "skipped"]);
const VOLUNTEER_STATUSES = new Set([
  "assigned",
  "confirmed",
  "declined",
  "completed",
]);
const EVENT_REGISTRATION_STATUSES = new Set([
  "registered",
  "waitlisted",
  "cancelled",
  "checked_in",
]);

async function eventAccess(eventId, user = null) {
  const [rows] = await db().execute(
    "SELECT * FROM church_events WHERE id = ? LIMIT 1",
    [eventId],
  );
  const event = rows[0];
  if (!event)
    throw Object.assign(new Error("The selected event does not exist"), {
      status: 404,
    });
  if (user)
    await assertWorkspaceEntity(user, {
      churchId: event.church_id,
      branchId: event.branch_id,
    });
  if (user?.role === "super_admin") return event;
  if (!user) return event;
  if (user.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [event.church_id, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(new Error("The event is outside your organization"), {
        status: 403,
      });
  } else if (["branch_admin", "event_manager"].includes(user.role)) {
    const ids = user.branch_ids || [];
    if (
      ids.length
        ? !event.branch_id || !ids.includes(event.branch_id)
        : event.church_id !== user.church_id
    )
      throw Object.assign(
        new Error("The event is outside your branch access"),
        { status: 403 },
      );
  } else if (event.church_id !== user.church_id)
    throw Object.assign(new Error("The event is outside your church access"), {
      status: 403,
    });
  return event;
}

function registrationName(row) {
  return (
    String(row.guest_name || "").trim() ||
    (row.member_id ? "Registered member" : "Guest")
  );
}

async function validateEventRegistrationPayload(
  row,
  user = null,
  event = null,
) {
  const selectedEvent = event || (await eventAccess(row.event_id, user));
  if (!row.church_id) row.church_id = selectedEvent.church_id;
  if (row.church_id !== selectedEvent.church_id)
    throw Object.assign(
      new Error("The registration church does not match the event"),
      { status: 400 },
    );
  if (row.branch_id && row.branch_id !== selectedEvent.branch_id)
    throw Object.assign(
      new Error("The registration branch does not match the event"),
      { status: 400 },
    );
  if (!row.member_id && !String(row.guest_name || "").trim())
    throw Object.assign(new Error("Select a member or provide a guest name"), {
      status: 400,
    });
  if (
    row.status !== undefined &&
    !EVENT_REGISTRATION_STATUSES.has(String(row.status))
  )
    throw Object.assign(new Error("Invalid registration status"), {
      status: 400,
    });
  if (row.member_id) {
    const [memberRows] = await db().execute(
      "SELECT id FROM church_members WHERE id = ? AND church_id = ? LIMIT 1",
      [row.member_id, selectedEvent.church_id],
    );
    if (!memberRows[0])
      throw Object.assign(
        new Error("The selected member does not belong to this church"),
        { status: 400 },
      );
  }
  return selectedEvent;
}

async function createRegistration({
  eventId,
  payload = {},
  user = null,
  request = null,
}) {
  const connection = await db().getConnection();
  try {
    await connection.beginTransaction();
    const [eventRows] = await connection.execute(
      "SELECT * FROM church_events WHERE id = ? FOR UPDATE",
      [eventId],
    );
    const event = eventRows[0];
    if (!event)
      throw Object.assign(new Error("The selected event does not exist"), {
        status: 404,
      });
    if (!event.registration_enabled)
      throw Object.assign(
        new Error("Registration is not open for this event"),
        { status: 400 },
      );
    if (
      event.registration_deadline &&
      new Date(
        String(event.registration_deadline).replace(" ", "T"),
      ).getTime() < Date.now()
    )
      throw Object.assign(new Error("Registration for this event has closed"), {
        status: 400,
      });
    if (user) {
      await eventAccess(eventId, user);
      await assertWorkspaceEntity(
        user,
        { churchId: event.church_id, branchId: event.branch_id },
        "write",
      );
    }
    const row = {
      ...payload,
      id: newId(),
      event_id: eventId,
      church_id: event.church_id,
      branch_id: payload.branch_id || event.branch_id || null,
      member_id: payload.member_id || null,
      guest_name: payload.guest_name || null,
      guest_email: payload.guest_email || null,
      guest_phone: payload.guest_phone || null,
      notes: payload.notes || null,
      status: "registered",
      registration_code: `SHEMA-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      created_by: user?.id || null,
    };
    await validateEventRegistrationPayload(row, user, event);
    const identity = row.member_id
      ? ["member_id", row.member_id]
      : [
          "guest_email",
          String(row.guest_email || "")
            .trim()
            .toLowerCase(),
        ];
    if (identity[1]) {
      const [existing] = await connection.execute(
        `SELECT id FROM event_registrations WHERE event_id = ? AND ${identity[0]} = ? AND status NOT IN ('cancelled') LIMIT 1`,
        [eventId, identity[1]],
      );
      if (existing[0])
        throw Object.assign(
          new Error("This person is already registered for the event"),
          { status: 409 },
        );
    }
    const [countRows] = await connection.execute(
      "SELECT COUNT(*) AS total FROM event_registrations WHERE event_id = ? AND status IN ('registered', 'checked_in')",
      [eventId],
    );
    const capacity = Number(event.registration_capacity || 0);
    if (capacity > 0 && Number(countRows[0]?.total || 0) >= capacity) {
      if (!event.waitlist_enabled)
        throw Object.assign(
          new Error("This event has reached its registration capacity"),
          { status: 409 },
        );
      row.status = "waitlisted";
    }
    const keys = [
      "id",
      "event_id",
      "church_id",
      "branch_id",
      "member_id",
      "guest_name",
      "guest_email",
      "guest_phone",
      "registration_code",
      "status",
      "notes",
      "created_by",
    ];
    await connection.execute(
      `INSERT INTO event_registrations (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`,
      keys.map((key) => jsonValue(row[key])),
    );
    await connection.commit();
    if (request)
      await writeAuditLog(request, {
        action: "event_registrations.created",
        entityType: "event_registrations",
        entityId: row.id,
        churchId: row.church_id,
        metadata: { status: row.status, event_id: eventId },
      });
    return row;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function eventForScopedChild(row, childTable, user) {
  const [eventRows] = await db().execute(
    `SELECT church_id, branch_id FROM church_events WHERE id = ? LIMIT 1`,
    [row.event_id],
  );
  const event = eventRows[0];
  if (!event)
    throw Object.assign(new Error("The selected event does not exist"), {
      status: 400,
    });
  if (user?.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [event.church_id, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("The selected event is outside your organization"),
        { status: 403 },
      );
  } else if (["branch_admin", "event_manager"].includes(user?.role)) {
    const ids = user.branch_ids || [];
    if (ids.length && (!event.branch_id || !ids.includes(event.branch_id)))
      throw Object.assign(
        new Error("The selected event is outside your branch access"),
        { status: 403 },
      );
    if (!ids.length && user.church_id !== event.church_id)
      throw Object.assign(
        new Error("The selected event is outside your church access"),
        { status: 403 },
      );
  } else if (
    user?.role !== "super_admin" &&
    user?.church_id !== event.church_id
  )
    throw Object.assign(
      new Error("The selected event is outside your church access"),
      { status: 403 },
    );
  if (childTable === "event_program_items") {
    if (!String(row.title || "").trim())
      throw Object.assign(new Error("A program item title is required"), {
        status: 400,
      });
    if (
      row.item_type !== undefined &&
      !PROGRAM_TYPES.has(String(row.item_type))
    )
      throw Object.assign(new Error("Invalid program item type"), {
        status: 400,
      });
    if (row.status !== undefined && !PROGRAM_STATUSES.has(String(row.status)))
      throw Object.assign(new Error("Invalid program item status"), {
        status: 400,
      });
    if (
      row.duration_minutes !== undefined &&
      row.duration_minutes !== null &&
      (Number(row.duration_minutes) < 0 ||
        !Number.isInteger(Number(row.duration_minutes)))
    )
      throw Object.assign(
        new Error("Duration must be a whole number of minutes"),
        { status: 400 },
      );
    if (row.leader_member_id) {
      const [leaderRows] = await db().execute(
        "SELECT id FROM church_members WHERE id = ? AND church_id = ? LIMIT 1",
        [row.leader_member_id, event.church_id],
      );
      if (!leaderRows[0])
        throw Object.assign(
          new Error("The program leader must belong to the event church"),
          { status: 400 },
        );
    }
  } else {
    if (!String(row.role_title || "").trim())
      throw Object.assign(new Error("A volunteer role is required"), {
        status: 400,
      });
    if (row.status !== undefined && !VOLUNTEER_STATUSES.has(String(row.status)))
      throw Object.assign(new Error("Invalid volunteer status"), {
        status: 400,
      });
    const [memberRows] = await db().execute(
      "SELECT id FROM church_members WHERE id = ? AND church_id = ? LIMIT 1",
      [row.member_id, event.church_id],
    );
    if (!memberRows[0])
      throw Object.assign(
        new Error("The volunteer must belong to the event church"),
        { status: 400 },
      );
  }
}

const GIVING_METHODS = new Set([
  "cash",
  "bank_transfer",
  "card",
  "mobile_money",
  "cheque",
  "other",
]);
const GIVING_STATUSES = new Set(["recorded", "voided"]);

async function validateGivingCategoryPayload(row, user) {
  if (!row.church_id || !String(row.name || "").trim())
    throw Object.assign(new Error("A church and category name are required"), {
      status: 400,
    });
  if (user?.role === "org_admin") {
    const [rows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [row.church_id, user.org_id],
    );
    if (!rows[0])
      throw Object.assign(
        new Error("The selected church is outside your organization"),
        { status: 403 },
      );
  } else if (user?.role !== "super_admin" && user?.church_id !== row.church_id)
    throw Object.assign(
      new Error("The selected church is outside your access scope"),
      { status: 403 },
    );
}

async function validateGivingRecordPayload(row, user) {
  if (!row.church_id || !row.giving_date)
    throw Object.assign(new Error("A church and giving date are required"), {
      status: 400,
    });
  if (
    !Number.isInteger(Number(row.amount_minor)) ||
    Number(row.amount_minor) <= 0
  )
    throw Object.assign(
      new Error(
        "Giving amount must be a positive whole number in minor currency units",
      ),
      { status: 400 },
    );
  if (
    row.giving_method !== undefined &&
    !GIVING_METHODS.has(String(row.giving_method))
  )
    throw Object.assign(new Error("Invalid giving method"), { status: 400 });
  if (row.status !== undefined && !GIVING_STATUSES.has(String(row.status)))
    throw Object.assign(new Error("Invalid giving status"), { status: 400 });
  if (user?.role === "org_admin") {
    const [rows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [row.church_id, user.org_id],
    );
    if (!rows[0])
      throw Object.assign(
        new Error("The selected church is outside your organization"),
        { status: 403 },
      );
  } else if (user?.role === "branch_admin") {
    if (
      user.branch_ids?.length &&
      (!row.branch_id || !user.branch_ids.includes(row.branch_id))
    )
      throw Object.assign(
        new Error(
          "This giving record must be assigned to one of your branches",
        ),
        { status: 403 },
      );
  } else if (user?.role !== "super_admin" && user?.church_id !== row.church_id)
    throw Object.assign(
      new Error("The selected church is outside your access scope"),
      { status: 403 },
    );
  if (row.branch_id) {
    const [branchRows] = await db().execute(
      "SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
      [row.branch_id, row.church_id],
    );
    if (!branchRows[0])
      throw Object.assign(
        new Error("The selected branch does not belong to this church"),
        { status: 400 },
      );
  }
  if (row.member_id) {
    const [memberRows] = await db().execute(
      "SELECT id FROM church_members WHERE id = ? AND church_id = ? LIMIT 1",
      [row.member_id, row.church_id],
    );
    if (!memberRows[0])
      throw Object.assign(
        new Error("The selected member does not belong to this church"),
        { status: 400 },
      );
  }
  if (row.category_id) {
    const [categoryRows] = await db().execute(
      "SELECT id FROM giving_categories WHERE id = ? AND church_id = ? LIMIT 1",
      [row.category_id, row.church_id],
    );
    if (!categoryRows[0])
      throw Object.assign(
        new Error(
          "The selected giving category does not belong to this church",
        ),
        { status: 400 },
      );
  }
}

const FINANCE_ACCOUNT_TYPES = new Set([
  "cash",
  "bank",
  "mobile_money",
  "petty_cash",
  "other",
]);
const FINANCE_ACCOUNT_STATUSES = new Set(["active", "inactive"]);
const FINANCE_TRANSACTION_TYPES = new Set(["income", "expense"]);
const FINANCE_STATUSES = new Set(["recorded", "voided"]);
const BUDGET_STATUSES = new Set(["draft", "active", "closed"]);

async function validateFinanceAccountPayload(row, user) {
  if (!row.church_id || !String(row.name || "").trim())
    throw Object.assign(new Error("A church and account name are required"), {
      status: 400,
    });
  if (
    row.account_type !== undefined &&
    !FINANCE_ACCOUNT_TYPES.has(String(row.account_type))
  )
    throw Object.assign(new Error("Invalid finance account type"), {
      status: 400,
    });
  if (
    row.status !== undefined &&
    !FINANCE_ACCOUNT_STATUSES.has(String(row.status))
  )
    throw Object.assign(new Error("Invalid finance account status"), {
      status: 400,
    });
  await validateGivingCategoryPayload(
    { church_id: row.church_id, name: "finance-account-scope" },
    user,
  );
  if (
    user?.role === "branch_admin" &&
    user.branch_ids?.length &&
    (!row.branch_id || !user.branch_ids.includes(row.branch_id))
  )
    throw Object.assign(
      new Error("This account must be assigned to one of your branches"),
      { status: 403 },
    );
  if (row.branch_id) {
    const [rows] = await db().execute(
      "SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
      [row.branch_id, row.church_id],
    );
    if (!rows[0])
      throw Object.assign(
        new Error("The selected branch does not belong to this church"),
        { status: 400 },
      );
  }
}

async function validateFinanceTransactionPayload(row, user) {
  if (
    !row.church_id ||
    !row.transaction_date ||
    !String(row.category || "").trim()
  )
    throw Object.assign(
      new Error("A church, date, and category are required"),
      { status: 400 },
    );
  if (
    !Number.isInteger(Number(row.amount_minor)) ||
    Number(row.amount_minor) <= 0
  )
    throw Object.assign(
      new Error(
        "Transaction amount must be a positive whole number in minor currency units",
      ),
      { status: 400 },
    );
  if (
    row.transaction_type !== undefined &&
    !FINANCE_TRANSACTION_TYPES.has(String(row.transaction_type))
  )
    throw Object.assign(new Error("Invalid transaction type"), { status: 400 });
  if (row.status !== undefined && !FINANCE_STATUSES.has(String(row.status)))
    throw Object.assign(new Error("Invalid finance transaction status"), {
      status: 400,
    });
  await validateGivingCategoryPayload(
    { church_id: row.church_id, name: "finance-transaction-scope" },
    user,
  );
  if (
    user?.role === "branch_admin" &&
    user.branch_ids?.length &&
    (!row.branch_id || !user.branch_ids.includes(row.branch_id))
  )
    throw Object.assign(
      new Error("This transaction must be assigned to one of your branches"),
      { status: 403 },
    );
  if (row.branch_id) {
    const [branchRows] = await db().execute(
      "SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
      [row.branch_id, row.church_id],
    );
    if (!branchRows[0])
      throw Object.assign(
        new Error("The selected branch does not belong to this church"),
        { status: 400 },
      );
  }
  if (row.account_id) {
    const [accountRows] = await db().execute(
      "SELECT id FROM finance_accounts WHERE id = ? AND church_id = ? LIMIT 1",
      [row.account_id, row.church_id],
    );
    if (!accountRows[0])
      throw Object.assign(
        new Error("The selected account does not belong to this church"),
        { status: 400 },
      );
  }
  if (row.giving_id) {
    const [givingRows] = await db().execute(
      "SELECT id FROM giving_records WHERE id = ? AND church_id = ? LIMIT 1",
      [row.giving_id, row.church_id],
    );
    if (!givingRows[0])
      throw Object.assign(
        new Error("The linked giving record does not belong to this church"),
        { status: 400 },
      );
  }
}

async function validateBudgetPayload(row, user) {
  if (
    !row.church_id ||
    !String(row.name || "").trim() ||
    !row.period_start ||
    !row.period_end
  )
    throw Object.assign(
      new Error("A church, budget name, and period are required"),
      { status: 400 },
    );
  if (new Date(row.period_end) < new Date(row.period_start))
    throw Object.assign(
      new Error("Budget end date must be after its start date"),
      { status: 400 },
    );
  if (
    !Number.isInteger(Number(row.amount_minor)) ||
    Number(row.amount_minor) <= 0
  )
    throw Object.assign(
      new Error(
        "Budget amount must be a positive whole number in minor currency units",
      ),
      { status: 400 },
    );
  if (row.status !== undefined && !BUDGET_STATUSES.has(String(row.status)))
    throw Object.assign(new Error("Invalid budget status"), { status: 400 });
  await validateGivingCategoryPayload(
    { church_id: row.church_id, name: "budget-scope" },
    user,
  );
  if (
    user?.role === "branch_admin" &&
    user.branch_ids?.length &&
    (!row.branch_id || !user.branch_ids.includes(row.branch_id))
  )
    throw Object.assign(
      new Error("This budget must be assigned to one of your branches"),
      { status: 403 },
    );
  if (row.branch_id) {
    const [rows] = await db().execute(
      "SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
      [row.branch_id, row.church_id],
    );
    if (!rows[0])
      throw Object.assign(
        new Error("The selected branch does not belong to this church"),
        { status: 400 },
      );
  }
}

const REQUEST_TYPES = new Set([
  "general",
  "prayer",
  "pastoral_visit",
  "counselling",
  "benevolence",
  "membership",
  "facility",
  "other",
]);
const REQUEST_PRIORITIES = new Set(["low", "normal", "high", "urgent"]);
const REQUEST_STATUSES = new Set([
  "new",
  "in_review",
  "in_progress",
  "resolved",
  "rejected",
]);

async function validateMemberRequestPayload(row, user) {
  if (user?.role === "church_member")
    row.church_id = row.church_id || user.church_id;
  if (!row.church_id || !String(row.subject || "").trim())
    throw Object.assign(
      new Error("A church and request subject are required"),
      { status: 400 },
    );
  if (
    row.request_type !== undefined &&
    !REQUEST_TYPES.has(String(row.request_type))
  )
    throw Object.assign(new Error("Invalid request type"), { status: 400 });
  if (
    row.priority !== undefined &&
    !REQUEST_PRIORITIES.has(String(row.priority))
  )
    throw Object.assign(new Error("Invalid request priority"), { status: 400 });
  if (row.status !== undefined && !REQUEST_STATUSES.has(String(row.status)))
    throw Object.assign(new Error("Invalid request status"), { status: 400 });
  if (user?.role === "church_member") {
    if (user.church_id !== row.church_id)
      throw Object.assign(
        new Error("The request is outside your church access"),
        { status: 403 },
      );
    row.requester_user_id = user.id;
  } else if (user?.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [row.church_id, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("The selected church is outside your organization"),
        { status: 403 },
      );
  } else if (user?.role === "branch_admin") {
    if (
      user.branch_ids?.length &&
      (!row.branch_id || !user.branch_ids.includes(row.branch_id))
    )
      throw Object.assign(
        new Error("This request must be assigned to one of your branches"),
        { status: 403 },
      );
  } else if (user?.role !== "super_admin" && user?.church_id !== row.church_id)
    throw Object.assign(
      new Error("The selected church is outside your access scope"),
      { status: 403 },
    );
  if (row.branch_id) {
    const [branchRows] = await db().execute(
      "SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
      [row.branch_id, row.church_id],
    );
    if (!branchRows[0])
      throw Object.assign(
        new Error("The selected branch does not belong to this church"),
        { status: 400 },
      );
  }
  if (row.member_id) {
    const [memberRows] = await db().execute(
      "SELECT id FROM church_members WHERE id = ? AND church_id = ? LIMIT 1",
      [row.member_id, row.church_id],
    );
    if (!memberRows[0])
      throw Object.assign(
        new Error("The selected member does not belong to this church"),
        { status: 400 },
      );
  }
}

async function validateNotificationPayload(row) {
  if (
    !row.recipient_user_id ||
    !String(row.title || "").trim() ||
    !String(row.body || "").trim()
  )
    throw Object.assign(
      new Error("A recipient, title, and body are required"),
      { status: 400 },
    );
  const [userRows] = await db().execute(
    "SELECT id FROM users WHERE id = ? LIMIT 1",
    [row.recipient_user_id],
  );
  if (!userRows[0])
    throw Object.assign(
      new Error("The notification recipient does not exist"),
      { status: 400 },
    );
}

async function notificationRecipients(user) {
  const workspace = user.active_workspace;
  if (workspace?.type === "organisation") {
    const [rows] = await db().execute(
      "SELECT u.id, u.email, p.full_name, p.role, p.org_id, p.church_id FROM users u JOIN profiles p ON p.id = u.id WHERE p.org_id = ? ORDER BY p.full_name, u.email",
      [workspace.organisation_id],
    );
    return rows;
  }
  if (workspace?.type === "church") {
    const [rows] = await db().execute(
      "SELECT u.id, u.email, p.full_name, p.role, p.org_id, p.church_id FROM users u JOIN profiles p ON p.id = u.id WHERE p.church_id = ? ORDER BY p.full_name, u.email",
      [workspace.church_id],
    );
    return rows;
  }
  if (workspace?.type === "branch") {
    const [rows] = await db().execute(
      "SELECT DISTINCT u.id, u.email, p.full_name, p.role, p.org_id, p.church_id FROM users u JOIN profiles p ON p.id = u.id JOIN church_memberships cm ON cm.user_id = u.id WHERE cm.branch_id = ? ORDER BY p.full_name, u.email",
      [workspace.branch_id],
    );
    return rows;
  }
  if (user.role === "super_admin") {
    const [rows] = await db().execute(
      "SELECT u.id, u.email, p.full_name, p.role, p.org_id, p.church_id FROM users u JOIN profiles p ON p.id = u.id ORDER BY p.full_name, u.email",
    );
    return rows;
  }
  if (user.role === "org_admin") {
    const [rows] = await db().execute(
      "SELECT u.id, u.email, p.full_name, p.role, p.org_id, p.church_id FROM users u JOIN profiles p ON p.id = u.id WHERE p.org_id = ? ORDER BY p.full_name, u.email",
      [user.org_id],
    );
    return rows;
  }
  if (user.role === "branch_admin" && user.branch_ids?.length) {
    const placeholders = user.branch_ids.map(() => "?").join(", ");
    const [rows] = await db().execute(
      `SELECT DISTINCT u.id, u.email, p.full_name, p.role, p.org_id, p.church_id FROM users u JOIN profiles p ON p.id = u.id JOIN church_memberships cm ON cm.user_id = u.id WHERE cm.branch_id IN (${placeholders}) ORDER BY p.full_name, u.email`,
      user.branch_ids,
    );
    return rows;
  }
  const [rows] = await db().execute(
    "SELECT u.id, u.email, p.full_name, p.role, p.org_id, p.church_id FROM users u JOIN profiles p ON p.id = u.id WHERE p.church_id = ? ORDER BY p.full_name, u.email",
    [user.church_id],
  );
  return rows;
}

function communicationScope(user) {
  const workspace = user?.active_workspace;
  if (workspace?.type === "organisation")
    return { organisationId: workspace.organisation_id, churchId: null, branchId: null };
  if (workspace?.type === "branch")
    return { organisationId: workspace.organisation_id || null, churchId: workspace.church_id, branchId: workspace.branch_id };
  if (workspace?.type === "church")
    return { organisationId: workspace.organisation_id || null, churchId: workspace.church_id, branchId: null };
  return { organisationId: user?.org_id || null, churchId: user?.church_id || null, branchId: null };
}

async function communicationAudienceRecipients(user, audience = {}) {
  const available = await notificationRecipients(user);
  const availableById = new Map(available.map((item) => [item.id, item]));
  const type = String(audience.type || audience.audience_type || "").trim();
  const targetId = String(audience.target_id || audience.targetId || "").trim();
  if (type === "workspace_all") return available;
  if (type === "individual") return available.filter((item) => item.id === targetId);
  if (type === "role") return available.filter((item) => item.role === targetId);
  if (type === "church") return available.filter((item) => item.church_id === targetId);
  if (type === "branch") {
    const [rows] = await db().execute(
      `SELECT DISTINCT u.id
         FROM users u
         JOIN profiles p ON p.id = u.id
         JOIN church_memberships cm ON cm.user_id = u.id
        WHERE cm.branch_id = ?`,
      [targetId],
    );
    return rows.map((item) => availableById.get(item.id)).filter(Boolean);
  }
  if (["ministry", "department", "group", "team"].includes(type)) {
    const [rows] = await db().execute(
      `SELECT DISTINCT u.id
         FROM church_group_members gm
         JOIN church_members cm ON cm.id = gm.member_id
         JOIN users u ON LOWER(u.email) = LOWER(cm.email)
         JOIN profiles p ON p.id = u.id
        WHERE gm.group_id = ? AND gm.status = 'active'`,
      [targetId],
    );
    return rows.map((item) => availableById.get(item.id)).filter(Boolean);
  }
  return [];
}

async function resolveCommunicationRecipients(user, audiences = []) {
  const included = new Map();
  const excluded = new Set();
  for (const audience of Array.isArray(audiences) ? audiences : []) {
    const rows = await communicationAudienceRecipients(user, audience);
    const mode = String(audience.include_mode || audience.mode || "include").toLowerCase();
    for (const row of rows) {
      if (mode === "exclude") excluded.add(row.id);
      else included.set(row.id, row);
    }
  }
  return [...included.values()].filter((row) => !excluded.has(row.id));
}

async function communicationScopeWhere(user, alias = "") {
  const prefix = alias ? `${alias}.` : "";
  const scope = communicationScope(user);
  if (user?.role === "super_admin" && user?.active_workspace?.type === "platform")
    return { sql: "1 = 1", params: [] };
  if (scope.organisationId)
    return { sql: `${prefix}organisation_id = ?`, params: [scope.organisationId] };
  if (scope.churchId)
    return { sql: `${prefix}church_id = ?`, params: [scope.churchId] };
  return { sql: "1 = 0", params: [] };
}

async function dispatchCommunication(user, communication, audiences) {
  const recipients = await resolveCommunicationRecipients(user, audiences);
  if (!recipients.length)
    throw Object.assign(new Error("No eligible recipients were found for this audience"), { status: 400 });
  const channels = Array.isArray(communication.channels) && communication.channels.length
    ? communication.channels
    : ["in_app"];
  const inApp = channels.includes("in_app");
  if (!inApp)
    throw Object.assign(new Error("Only the configured in-app channel is available at this stage"), { status: 400 });
  for (const recipient of recipients) {
    const notification = {
      id: newId(),
      church_id: recipient.church_id || user.church_id || null,
      branch_id: null,
      recipient_user_id: recipient.id,
      notification_type: communication.category || "general",
      title: communication.subject,
      body: communication.body,
      link_url: "/communications",
    };
    await db().execute(
      `INSERT INTO notifications (id, church_id, branch_id, recipient_user_id, notification_type, title, body, link_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [notification.id, notification.church_id, notification.branch_id, notification.recipient_user_id, notification.notification_type, notification.title, notification.body, notification.link_url],
    );
    await queueNotificationDeliveries(notification);
    await db().execute(
      `INSERT IGNORE INTO communication_recipients (id, communication_id, recipient_user_id, channel, status, delivered_at)
       VALUES (?, ?, ?, 'in_app', 'sent', NOW())`,
      [newId(), communication.id, recipient.id],
    );
  }
  await db().execute(
    "UPDATE communications SET status = 'sent', sent_at = NOW() WHERE id = ?",
    [communication.id],
  );
  return { recipients };
}

const NOTIFICATION_CHANNELS = ["in_app", "email", "sms", "push"];
const NOTIFICATION_TYPES = [
  "general",
  "announcement",
  "event",
  "sermon",
  "request",
  "finance",
  "pastoral",
];

async function notificationPreferencesFor(
  userId,
  notificationType = "general",
) {
  const [rows] = await db().execute(
    "SELECT * FROM notification_preferences WHERE user_id = ? AND notification_type IN (?, ?) ORDER BY notification_type = ? ASC",
    [userId, "general", notificationType, notificationType],
  );
  const general =
    rows.find((item) => item.notification_type === "general") || {};
  const specific =
    rows.find((item) => item.notification_type === notificationType) || {};
  return {
    in_app: specific.in_app_enabled ?? general.in_app_enabled ?? 1,
    email: specific.email_enabled ?? general.email_enabled ?? 0,
    sms: specific.sms_enabled ?? general.sms_enabled ?? 0,
    push: specific.push_enabled ?? general.push_enabled ?? 0,
  };
}

async function queueNotificationDeliveries(notification) {
  const preferences = await notificationPreferencesFor(
    notification.recipient_user_id,
    notification.notification_type,
  );
  for (const channel of NOTIFICATION_CHANNELS) {
    if (!preferences[channel]) continue;
    const sentAt =
      channel === "in_app"
        ? new Date().toISOString().slice(0, 19).replace("T", " ")
        : null;
    const status = channel === "in_app" ? "sent" : "pending";
    await db().execute(
      `INSERT IGNORE INTO notification_deliveries (id, notification_id, recipient_user_id, channel, status, attempt_count, next_attempt_at, sent_at)
       VALUES (?, ?, ?, ?, ?, 0, CASE WHEN ? = 'pending' THEN NOW() ELSE NULL END, ?)`,
      [
        newId(),
        notification.id,
        notification.recipient_user_id,
        channel,
        status,
        status,
        sentAt,
      ],
    );
  }
}

async function deliverNotification(channel, notification, recipient) {
  if (channel === "email") {
    if (!process.env.RESEND_API_KEY || !process.env.NOTIFICATION_FROM_EMAIL)
      throw new Error("Email provider is not configured");
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.NOTIFICATION_FROM_EMAIL,
        to: [recipient.email],
        subject: notification.title,
        text: notification.body,
      }),
    });
    if (!response.ok)
      throw new Error(`Email provider returned ${response.status}`);
    return (await response.json()).id || null;
  }
  if (channel === "sms") {
    if (
      !process.env.TWILIO_ACCOUNT_SID ||
      !process.env.TWILIO_AUTH_TOKEN ||
      !process.env.TWILIO_FROM_NUMBER
    )
      throw new Error("SMS provider is not configured");
    const phone = recipient.phone;
    if (!phone) throw new Error("Recipient has no phone number");
    const auth = Buffer.from(
      `${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`,
    ).toString("base64");
    const params = new URLSearchParams({
      From: process.env.TWILIO_FROM_NUMBER,
      To: phone,
      Body: `${notification.title}\n${notification.body}`,
    });
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params,
      },
    );
    if (!response.ok)
      throw new Error(`SMS provider returned ${response.status}`);
    return (await response.json()).sid || null;
  }
  if (channel === "push") {
    if (!process.env.PUSH_PROVIDER_WEBHOOK)
      throw new Error("Push provider is not configured");
    const response = await fetch(process.env.PUSH_PROVIDER_WEBHOOK, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.PUSH_PROVIDER_TOKEN
          ? { Authorization: `Bearer ${process.env.PUSH_PROVIDER_TOKEN}` }
          : {}),
      },
      body: JSON.stringify({
        user_id: recipient.id,
        title: notification.title,
        body: notification.body,
        link_url: notification.link_url,
      }),
    });
    if (!response.ok)
      throw new Error(`Push provider returned ${response.status}`);
    return response.headers.get("x-message-id") || null;
  }
  return null;
}

async function processNotificationOutbox(limit = 25) {
  const [deliveries] = await db().execute(
    `SELECT d.*, n.title, n.body, n.link_url, n.notification_type, u.email, p.full_name
       FROM notification_deliveries d
       JOIN notifications n ON n.id = d.notification_id
       JOIN users u ON u.id = d.recipient_user_id
       LEFT JOIN profiles p ON p.id = u.id
      WHERE d.status IN ('pending', 'failed') AND d.attempt_count < 5 AND (d.next_attempt_at IS NULL OR d.next_attempt_at <= NOW())
      ORDER BY d.created_at LIMIT ?`,
    [Number(limit)],
  );
  for (const delivery of deliveries) {
    await db().execute(
      "UPDATE notification_deliveries SET status = 'sending', attempt_count = attempt_count + 1 WHERE id = ? AND status IN ('pending', 'failed')",
      [delivery.id],
    );
    try {
      const providerId = await deliverNotification(delivery.channel, delivery, {
        id: delivery.recipient_user_id,
        email: delivery.email,
        full_name: delivery.full_name,
        phone: null,
      });
      await db().execute(
        "UPDATE notification_deliveries SET status = 'sent', provider_message_id = ?, sent_at = NOW(), last_error = NULL WHERE id = ?",
        [providerId, delivery.id],
      );
    } catch (error) {
      const backoffMinutes = Math.min(
        60,
        2 ** Math.max(0, Number(delivery.attempt_count || 0)),
      );
      await db().execute(
        "UPDATE notification_deliveries SET status = 'failed', last_error = ?, next_attempt_at = DATE_ADD(NOW(), INTERVAL ? MINUTE) WHERE id = ?",
        [error.message, backoffMinutes, delivery.id],
      );
    }
  }
  return deliveries.length;
}

const FACILITY_TYPES = new Set([
  "building",
  "hall",
  "office",
  "classroom",
  "storage",
  "residence",
  "other",
]);
const FACILITY_STATUSES = new Set(["active", "inactive", "under_maintenance"]);
const ASSET_CATEGORIES = new Set([
  "equipment",
  "furniture",
  "instrument",
  "vehicle",
  "technology",
  "property",
  "other",
]);
const ASSET_CONDITIONS = new Set([
  "new",
  "good",
  "fair",
  "poor",
  "damaged",
  "disposed",
]);
const ASSET_STATUSES = new Set(["active", "inactive", "disposed"]);

async function validateOperationsParentPayload(row, table, user) {
  if (!row.church_id || !String(row.name || "").trim())
    throw Object.assign(new Error("A church and name are required"), {
      status: 400,
    });
  if (table === "church_facilities") {
    if (
      row.facility_type !== undefined &&
      !FACILITY_TYPES.has(String(row.facility_type))
    )
      throw Object.assign(new Error("Invalid facility type"), { status: 400 });
    if (row.status !== undefined && !FACILITY_STATUSES.has(String(row.status)))
      throw Object.assign(new Error("Invalid facility status"), {
        status: 400,
      });
  } else {
    if (
      row.asset_category !== undefined &&
      !ASSET_CATEGORIES.has(String(row.asset_category))
    )
      throw Object.assign(new Error("Invalid asset category"), { status: 400 });
    if (
      row.condition_status !== undefined &&
      !ASSET_CONDITIONS.has(String(row.condition_status))
    )
      throw Object.assign(new Error("Invalid asset condition"), {
        status: 400,
      });
    if (row.status !== undefined && !ASSET_STATUSES.has(String(row.status)))
      throw Object.assign(new Error("Invalid asset status"), { status: 400 });
    if (
      row.purchase_cost_minor !== undefined &&
      row.purchase_cost_minor !== null &&
      Number(row.purchase_cost_minor) < 0
    )
      throw Object.assign(new Error("Purchase cost cannot be negative"), {
        status: 400,
      });
    if (row.facility_id) {
      const [facilityRows] = await db().execute(
        "SELECT id FROM church_facilities WHERE id = ? AND church_id = ? LIMIT 1",
        [row.facility_id, row.church_id],
      );
      if (!facilityRows[0])
        throw Object.assign(
          new Error("The selected facility does not belong to this church"),
          { status: 400 },
        );
    }
  }
  if (user?.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [row.church_id, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("The selected church is outside your organization"),
        { status: 403 },
      );
  } else if (user?.role === "branch_admin") {
    if (
      user.branch_ids?.length &&
      (!row.branch_id || !user.branch_ids.includes(row.branch_id))
    )
      throw Object.assign(
        new Error("This record must be assigned to one of your branches"),
        { status: 403 },
      );
  } else if (user?.role !== "super_admin" && user?.church_id !== row.church_id)
    throw Object.assign(
      new Error("The selected church is outside your access scope"),
      { status: 403 },
    );
  if (row.branch_id) {
    const [branchRows] = await db().execute(
      "SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
      [row.branch_id, row.church_id],
    );
    if (!branchRows[0])
      throw Object.assign(
        new Error("The selected branch does not belong to this church"),
        { status: 400 },
      );
  }
}

async function validateMaintenancePayload(row, user) {
  if (
    !row.asset_id ||
    !row.maintenance_date ||
    !String(row.description || "").trim()
  )
    throw Object.assign(
      new Error("An asset, date, and maintenance description are required"),
      { status: 400 },
    );
  if (Number(row.cost_minor || 0) < 0)
    throw Object.assign(new Error("Maintenance cost cannot be negative"), {
      status: 400,
    });
  const [assetRows] = await db().execute(
    "SELECT church_id, branch_id FROM church_assets WHERE id = ? LIMIT 1",
    [row.asset_id],
  );
  const asset = assetRows[0];
  if (!asset)
    throw Object.assign(new Error("The selected asset does not exist"), {
      status: 400,
    });
  if (user?.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [asset.church_id, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("The selected asset is outside your organization"),
        { status: 403 },
      );
  } else if (
    user?.role === "branch_admin" &&
    user.branch_ids?.length &&
    !user.branch_ids.includes(asset.branch_id)
  )
    throw Object.assign(
      new Error("The selected asset is outside your branch access"),
      { status: 403 },
    );
  else if (user?.role !== "super_admin" && user?.church_id !== asset.church_id)
    throw Object.assign(
      new Error("The selected asset is outside your church access"),
      { status: 403 },
    );
}

const ANNOUNCEMENT_STATUSES = new Set(["draft", "published", "archived"]);

async function validateAnnouncementPayload(
  row,
  fallbackChurchId = null,
  user = null,
) {
  const churchId = row.church_id || fallbackChurchId;
  if (!churchId)
    throw Object.assign(
      new Error("A church is required for every announcement"),
      { status: 400 },
    );
  if (!row.title || !String(row.title).trim())
    throw Object.assign(new Error("An announcement title is required"), {
      status: 400,
    });
  if (!row.body || !String(row.body).trim())
    throw Object.assign(new Error("Announcement content is required"), {
      status: 400,
    });
  if (
    row.status !== undefined &&
    row.status !== null &&
    !ANNOUNCEMENT_STATUSES.has(String(row.status))
  )
    throw Object.assign(new Error("Invalid announcement status"), {
      status: 400,
    });
  if (user?.role === "org_admin") {
    const [churchRows] = await db().execute(
      "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
      [churchId, user.org_id],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("The selected church is outside your organization"),
        { status: 403 },
      );
  } else if (user?.role === "branch_admin" && user.branch_ids?.length) {
    if (!row.branch_id || !user.branch_ids.includes(row.branch_id))
      throw Object.assign(
        new Error("This announcement must be assigned to one of your branches"),
        { status: 403 },
      );
  } else if (user?.role !== "super_admin" && user?.church_id !== churchId) {
    throw Object.assign(
      new Error("The selected church is outside your access scope"),
      { status: 403 },
    );
  }
  if (row.branch_id) {
    const [branchRows] = await db().execute(
      "SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
      [row.branch_id, churchId],
    );
    if (!branchRows[0])
      throw Object.assign(
        new Error("The selected branch does not belong to this church"),
        { status: 400 },
      );
  }
}

async function assertSelectedWorkspacePayload(row, user) {
  const workspace = user?.active_workspace;
  if (!workspace || workspace.type === "platform") return;
  if (workspace.type === "organisation") {
    if (row.org_id && row.org_id !== workspace.organisation_id)
      throw Object.assign(
        new Error(
          "The selected record is outside the active organisation workspace",
        ),
        { status: 403, code: "WORKSPACE_SCOPE_VIOLATION" },
      );
    if (row.church_id) {
      const [churchRows] = await db().execute(
        "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
        [row.church_id, workspace.organisation_id],
      );
      if (!churchRows[0])
        throw Object.assign(
          new Error(
            "The selected church is outside the active organisation workspace",
          ),
          { status: 403, code: "WORKSPACE_SCOPE_VIOLATION" },
        );
    }
  }
  if (workspace.type === "church") {
    if (row.church_id && row.church_id !== workspace.church_id)
      throw Object.assign(
        new Error("The selected record is outside the active church workspace"),
        { status: 403, code: "WORKSPACE_SCOPE_VIOLATION" },
      );
    if (row.branch_id) {
      const [branchRows] = await db().execute(
        "SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
        [row.branch_id, workspace.church_id],
      );
      if (!branchRows[0])
        throw Object.assign(
          new Error(
            "The selected branch is outside the active church workspace",
          ),
          { status: 403, code: "WORKSPACE_SCOPE_VIOLATION" },
        );
    }
  }
  if (workspace.type === "branch") {
    if (row.church_id && row.church_id !== workspace.church_id)
      throw Object.assign(
        new Error("The selected record is outside the active branch workspace"),
        { status: 403, code: "WORKSPACE_SCOPE_VIOLATION" },
      );
    if (row.branch_id !== undefined && row.branch_id !== workspace.branch_id)
      throw Object.assign(
        new Error(
          "The selected record must remain in the active branch workspace",
        ),
        { status: 403, code: "WORKSPACE_SCOPE_VIOLATION" },
      );
  }
}

async function insertRows(req, table, body) {
  const scope = scopeFor(table, req.user, "insert");
  if (scope.sql === "1=0")
    throw Object.assign(new Error("You cannot insert into this scope"), {
      status: 403,
    });
  const source = Array.isArray(body.payload) ? body.payload : [body.payload];
  if (table === "event_registrations") {
    const created = [];
    for (const input of source)
      created.push(
        await createRegistration({
          eventId: input.event_id,
          payload: input,
          user: req.user,
          request: req,
        }),
      );
    return created.length === 1 ? created[0] : created;
  }
  const rows = [];
  for (const input of source) {
    const row = { ...input };
    if (!row.id && TABLE_COLUMNS[table].includes("id")) row.id = newId();
    await assertSelectedWorkspacePayload(row, req.user);
    if (table === "sermons" && !row.sermon_date)
      row.sermon_date = new Date().toISOString().slice(0, 10);
    if (table === "sermons") {
      row.status = row.status || "draft";
      await validateSermonPayload(row, req.user);
      if (row.status !== "draft") {
        row.reviewed_by = req.user.id;
        row.reviewed_at = new Date()
          .toISOString()
          .slice(0, 19)
          .replace("T", " ");
        if (row.status === "published")
          row.published_at = row.published_at || row.reviewed_at;
      }
    }
    if (table === "church_members") {
      await validateMemberPayload(row, null, req.user);
      row.created_by = req.user.id;
    }
    if (["member_families", "church_groups"].includes(table)) {
      await validateCommunityParentPayload(row, table, req.user);
      row.created_by = req.user.id;
    }
    if (["member_family_members", "church_group_members"].includes(table))
      await validateCommunityLinkPayload(row, table, req.user);
    if (table === "attendance_sessions") {
      await validateAttendanceSessionPayload(row, req.user);
      row.created_by = req.user.id;
    }
    if (table === "attendance_entries") {
      await validateAttendanceEntryPayload(row, req.user);
      row.created_by = req.user.id;
    }
    if (table === "discipleship_tracks") {
      await validateDiscipleshipTrackPayload(row, req.user);
      row.created_by = req.user.id;
    }
    if (table === "discipleship_enrollments") {
      await validateDiscipleshipEnrollmentPayload(row, req.user);
      row.created_by = req.user.id;
    }
    if (table === "pastoral_care_cases") {
      await validateCareCasePayload(row, req.user);
      row.opened_by = req.user.id;
    }
    if (
      table === "event_program_items" ||
      table === "event_volunteer_assignments"
    ) {
      await eventForScopedChild(row, table, req.user);
      row.created_by = req.user.id;
    }
    if (table === "giving_categories") {
      await validateGivingCategoryPayload(row, req.user);
    }
    if (table === "giving_records") {
      await validateGivingRecordPayload(row, req.user);
      row.recorded_by = req.user.id;
    }
    if (table === "finance_accounts") {
      await validateFinanceAccountPayload(row, req.user);
      row.created_by = req.user.id;
    }
    if (table === "finance_transactions") {
      await validateFinanceTransactionPayload(row, req.user);
      row.recorded_by = req.user.id;
    }
    if (table === "finance_budgets") {
      await validateBudgetPayload(row, req.user);
      row.created_by = req.user.id;
    }
    if (table === "member_requests") {
      await validateMemberRequestPayload(row, req.user);
      row.requester_user_id = row.requester_user_id || req.user.id;
    }
    if (table === "notifications") await validateNotificationPayload(row);
    if (table === "church_facilities" || table === "church_assets") {
      await validateOperationsParentPayload(row, table, req.user);
      row.created_by = req.user.id;
    }
    if (table === "asset_maintenance") {
      await validateMaintenancePayload(row, req.user);
      row.recorded_by = req.user.id;
    }
    if (table === "church_events") {
      await validateEventPayload(row, null, req.user);
      row.created_by = req.user.id;
    }
    if (table === "church_announcements") {
      await validateAnnouncementPayload(row, null, req.user);
      row.created_by = req.user.id;
    }
    if (SERMON_CHILD_TABLES.has(table)) {
      await validateSermonChildPayload(row, table, req.user);
      if (table === "sermon_media" || table === "sermon_transcripts")
        row.created_by = req.user.id;
      if (table === "sermon_processing_jobs") row.requested_by = req.user.id;
      if (table === "sermon_ai_outputs") row.generated_by = req.user.id;
      if (table === "sermon_media" && row.publication_status === "published") {
        row.published_by = req.user.id;
        row.published_at = new Date()
          .toISOString()
          .slice(0, 19)
          .replace("T", " ");
      }
    }
    const keys = Object.keys(row).filter((key) =>
      TABLE_COLUMNS[table].includes(key),
    );
    const values = keys.map((key) => jsonValue(row[key]));
    const placeholders = keys.map(() => "?").join(", ");
    await db().execute(
      `INSERT INTO \`${table}\` (${keys.map((key) => `\`${key}\``).join(", ")}) VALUES (${placeholders})`,
      values,
    );
    if (table === "notifications") await queueNotificationDeliveries(row);
    rows.push(row);
    await writeAuditLog(req, {
      action: `${table}.created`,
      entityType: table,
      entityId: row.id || null,
      churchId: row.church_id || req.user?.church_id || null,
      metadata: { changed_fields: keys },
    });
  }
  return rows.length === 1 ? rows[0] : rows;
}

async function updateRows(req, table, body) {
  const scope = scopeFor(table, req.user, "update");
  const { clauses, params } = filtersFor(body, table);
  const where = appendWhere(clauses, params, scope);
  const payload = { ...(body.payload || {}) };
  await assertSelectedWorkspacePayload(payload, req.user);
  if (table === "sermons" && payload.status !== undefined) {
    await validateSermonPayload(payload, req.user);
    if (payload.status !== "draft") {
      payload.reviewed_by = req.user.id;
      payload.reviewed_at = new Date()
        .toISOString()
        .slice(0, 19)
        .replace("T", " ");
      if (payload.status === "published")
        payload.published_at = payload.published_at || payload.reviewed_at;
    } else {
      payload.published_at = null;
    }
  }
  if (table === "church_members") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingMember = {};
    if (idFilter) {
      const [memberRows] = await db().execute(
        "SELECT church_id, branch_id FROM church_members WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingMember = memberRows[0] || {};
    }
    await validateMemberPayload(
      { ...existingMember, ...payload },
      existingMember.church_id || null,
      req.user,
    );
  }
  if (["member_families", "church_groups"].includes(table)) {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingParent = {};
    if (idFilter) {
      const [parentRows] = await db().execute(
        `SELECT church_id, branch_id FROM ${table} WHERE id = ? LIMIT 1`,
        [idFilter.value],
      );
      existingParent = parentRows[0] || {};
    }
    await validateCommunityParentPayload(
      { ...existingParent, ...payload },
      table,
      req.user,
    );
  }
  if (["member_family_members", "church_group_members"].includes(table)) {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingLink = {};
    if (idFilter) {
      const [linkRows] = await db().execute(
        `SELECT * FROM ${table} WHERE id = ? LIMIT 1`,
        [idFilter.value],
      );
      existingLink = linkRows[0] || {};
    }
    await validateCommunityLinkPayload(
      { ...existingLink, ...payload },
      table,
      req.user,
    );
  }
  if (table === "attendance_sessions") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingSession = {};
    if (idFilter) {
      const [sessionRows] = await db().execute(
        "SELECT church_id, branch_id, event_id, session_date, service_name FROM attendance_sessions WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingSession = sessionRows[0] || {};
    }
    await validateAttendanceSessionPayload(
      { ...existingSession, ...payload },
      req.user,
    );
  }
  if (table === "attendance_entries") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingEntry = {};
    if (idFilter) {
      const [entryRows] = await db().execute(
        "SELECT * FROM attendance_entries WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingEntry = entryRows[0] || {};
    }
    await validateAttendanceEntryPayload(
      { ...existingEntry, ...payload },
      req.user,
    );
  }
  if (table === "discipleship_tracks") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingTrack = {};
    if (idFilter) {
      const [trackRows] = await db().execute(
        "SELECT church_id, branch_id, category, status, duration_weeks FROM discipleship_tracks WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingTrack = trackRows[0] || {};
    }
    await validateDiscipleshipTrackPayload(
      { ...existingTrack, ...payload },
      req.user,
    );
  }
  if (table === "discipleship_enrollments") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingEnrollment = {};
    if (idFilter) {
      const [enrollmentRows] = await db().execute(
        "SELECT * FROM discipleship_enrollments WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingEnrollment = enrollmentRows[0] || {};
    }
    await validateDiscipleshipEnrollmentPayload(
      { ...existingEnrollment, ...payload },
      req.user,
    );
  }
  if (table === "pastoral_care_cases") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingCase = {};
    if (idFilter) {
      const [caseRows] = await db().execute(
        "SELECT church_id, branch_id, member_id, case_type, priority, status, summary FROM pastoral_care_cases WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingCase = caseRows[0] || {};
    }
    await validateCareCasePayload({ ...existingCase, ...payload }, req.user);
  }
  if (
    table === "event_program_items" ||
    table === "event_volunteer_assignments"
  ) {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingItem = {};
    if (idFilter) {
      const [itemRows] = await db().execute(
        `SELECT * FROM ${table} WHERE id = ? LIMIT 1`,
        [idFilter.value],
      );
      existingItem = itemRows[0] || {};
    }
    await eventForScopedChild({ ...existingItem, ...payload }, table, req.user);
  }
  if (table === "event_registrations") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    const [registrationRows] = await db().execute(
      "SELECT * FROM event_registrations WHERE id = ? LIMIT 1",
      [idFilter?.value || ""],
    );
    const existingRegistration = registrationRows[0];
    if (!existingRegistration)
      throw Object.assign(new Error("Registration not found"), { status: 404 });
    await eventAccess(existingRegistration.event_id, req.user);
    if (
      payload.status !== undefined &&
      !EVENT_REGISTRATION_STATUSES.has(String(payload.status))
    )
      throw Object.assign(new Error("Invalid registration status"), {
        status: 400,
      });
    if (payload.status === "checked_in")
      payload.checked_in_at =
        existingRegistration.checked_in_at ||
        new Date().toISOString().slice(0, 19).replace("T", " ");
    if (payload.status && payload.status !== "checked_in")
      payload.checked_in_at = null;
  }
  if (table === "giving_categories") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingCategory = {};
    if (idFilter) {
      const [rows] = await db().execute(
        "SELECT church_id, name FROM giving_categories WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingCategory = rows[0] || {};
    }
    await validateGivingCategoryPayload(
      { ...existingCategory, ...payload },
      req.user,
    );
  }
  if (table === "giving_records") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingRecord = {};
    if (idFilter) {
      const [rows] = await db().execute(
        "SELECT church_id, branch_id, member_id, category_id, amount_minor, giving_date, giving_method, status FROM giving_records WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingRecord = rows[0] || {};
    }
    await validateGivingRecordPayload(
      { ...existingRecord, ...payload },
      req.user,
    );
  }
  if (table === "finance_accounts") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingAccount = {};
    if (idFilter) {
      const [rows] = await db().execute(
        "SELECT church_id, branch_id, name, account_type, status FROM finance_accounts WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingAccount = rows[0] || {};
    }
    await validateFinanceAccountPayload(
      { ...existingAccount, ...payload },
      req.user,
    );
  }
  if (table === "finance_transactions") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingTransaction = {};
    if (idFilter) {
      const [rows] = await db().execute(
        "SELECT church_id, branch_id, account_id, giving_id, transaction_type, category, amount_minor, transaction_date, status FROM finance_transactions WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingTransaction = rows[0] || {};
    }
    await validateFinanceTransactionPayload(
      { ...existingTransaction, ...payload },
      req.user,
    );
  }
  if (table === "finance_budgets") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingBudget = {};
    if (idFilter) {
      const [rows] = await db().execute(
        "SELECT church_id, branch_id, name, period_start, period_end, amount_minor, status FROM finance_budgets WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingBudget = rows[0] || {};
    }
    await validateBudgetPayload({ ...existingBudget, ...payload }, req.user);
  }
  if (table === "member_requests") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingRequest = {};
    if (idFilter) {
      const [rows] = await db().execute(
        "SELECT church_id, branch_id, member_id, requester_user_id, request_type, priority, status, subject FROM member_requests WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingRequest = rows[0] || {};
    }
    await validateMemberRequestPayload(
      { ...existingRequest, ...payload },
      req.user,
    );
  }
  if (table === "notifications") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingNotification = {};
    if (idFilter) {
      const [rows] = await db().execute(
        "SELECT recipient_user_id, title, body FROM notifications WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingNotification = rows[0] || {};
    }
    await validateNotificationPayload({ ...existingNotification, ...payload });
  }
  if (table === "church_facilities" || table === "church_assets") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingRecord = {};
    if (idFilter) {
      const [rows] = await db().execute(
        `SELECT * FROM ${table} WHERE id = ? LIMIT 1`,
        [idFilter.value],
      );
      existingRecord = rows[0] || {};
    }
    await validateOperationsParentPayload(
      { ...existingRecord, ...payload },
      table,
      req.user,
    );
  }
  if (table === "asset_maintenance") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingMaintenance = {};
    if (idFilter) {
      const [rows] = await db().execute(
        "SELECT * FROM asset_maintenance WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingMaintenance = rows[0] || {};
    }
    await validateMaintenancePayload(
      { ...existingMaintenance, ...payload },
      req.user,
    );
  }
  if (table === "church_events") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingEvent = {};
    if (idFilter) {
      const [eventRows] = await db().execute(
        "SELECT church_id, branch_id, title, starts_at, event_type, status FROM church_events WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingEvent = eventRows[0] || {};
    }
    await validateEventPayload(
      { ...existingEvent, ...payload },
      existingEvent.church_id || null,
      req.user,
    );
  }
  if (table === "church_announcements") {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingAnnouncement = {};
    if (idFilter) {
      const [announcementRows] = await db().execute(
        "SELECT church_id, branch_id, title, body, status FROM church_announcements WHERE id = ? LIMIT 1",
        [idFilter.value],
      );
      existingAnnouncement = announcementRows[0] || {};
    }
    await validateAnnouncementPayload(
      { ...existingAnnouncement, ...payload },
      existingAnnouncement.church_id || null,
      req.user,
    );
  }
  if (SERMON_CHILD_TABLES.has(table)) {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    let existingChild = {};
    if (idFilter) {
      const [childRows] = await db().execute(
        `SELECT * FROM \`${table}\` WHERE id = ? LIMIT 1`,
        [idFilter.value],
      );
      existingChild = childRows[0] || {};
    }
    await validateSermonChildPayload(
      { ...existingChild, ...payload },
      table,
      req.user,
    );
    if (
      table === "sermon_media" &&
      payload.publication_status === "published"
    ) {
      payload.published_by = req.user.id;
      payload.published_at = new Date()
        .toISOString()
        .slice(0, 19)
        .replace("T", " ");
    }
    if (
      table === "sermon_transcripts" &&
      ["approved", "rejected"].includes(String(payload.status || ""))
    ) {
      payload.approved_by = req.user.id;
      payload.approved_at = new Date()
        .toISOString()
        .slice(0, 19)
        .replace("T", " ");
    }
    if (
      table === "sermon_ai_outputs" &&
      ["approved", "rejected"].includes(String(payload.status || ""))
    ) {
      payload.reviewed_by = req.user.id;
      payload.reviewed_at = new Date()
        .toISOString()
        .slice(0, 19)
        .replace("T", " ");
    }
  }
  const keys = Object.keys(payload).filter(
    (key) =>
      TABLE_COLUMNS[table].includes(key) &&
      key !== "id" &&
      !(
        ["church_members", "church_events", "church_announcements"].includes(
          table,
        ) && key === "created_by"
      ),
  );
  if (!keys.length) return [];
  const values = keys.map((key) => jsonValue(payload[key]));
  const [result] = await db().execute(
    `UPDATE \`${table}\` SET ${keys.map((key) => `\`${key}\` = ?`).join(", ")}${where.sql}`,
    [...values, ...where.params],
  );
  if (result.affectedRows) {
    const idFilter = (body.filters || []).find(
      (filter) => filter.column === "id" && filter.operator === "eq",
    );
    await writeAuditLog(req, {
      action: `${table}.updated`,
      entityType: table,
      entityId: idFilter?.value || null,
      churchId: await auditChurchId(req, table, body),
      metadata: { changed_fields: keys },
    });
  }
  return { count: result.affectedRows };
}

async function deleteRows(req, table, body) {
  const scope = scopeFor(table, req.user, "delete");
  const { clauses, params } = filtersFor(body, table);
  const where = appendWhere(clauses, params, scope);
  const churchId = await auditChurchId(req, table, body);
  const idFilter = (body.filters || []).find(
    (filter) => filter.column === "id" && filter.operator === "eq",
  );
  const [result] = await db().execute(
    `DELETE FROM \`${table}\`${where.sql}`,
    where.params,
  );
  if (result.affectedRows) {
    await writeAuditLog(req, {
      action: `${table}.deleted`,
      entityType: table,
      entityId: idFilter?.value || null,
      churchId,
      metadata: { deleted_rows: result.affectedRows },
    });
  }
  return { count: result.affectedRows };
}

async function upsertRows(req, table, body) {
  const scope = scopeFor(table, req.user, "insert");
  if (scope.sql === "1=0")
    throw Object.assign(new Error("You cannot write into this scope"), {
      status: 403,
    });
  const payload = { ...(body.payload || {}) };
  await assertSelectedWorkspacePayload(payload, req.user);
  if (!payload.id && TABLE_COLUMNS[table].includes("id")) payload.id = newId();
  if (table === "live_sessions") {
    const [existing] = await db().execute(
      "SELECT id FROM live_sessions WHERE church_id = ? AND ((branch_id IS NULL AND ? IS NULL) OR branch_id = ?) LIMIT 1",
      [payload.church_id, payload.branch_id ?? null, payload.branch_id ?? null],
    );
    if (existing[0]) {
      const updateBody = {
        ...body,
        filters: [{ column: "id", operator: "eq", value: existing[0].id }],
        payload,
      };
      await updateRows(req, table, updateBody);
      const rows = await queryRows(req, table, {
        columns: "*",
        filters: [{ column: "id", operator: "eq", value: existing[0].id }],
        orders: [],
        limit: 1,
        offset: 0,
      });
      return rows[0] || null;
    }
  }
  if (body.onConflict && body.onConflict !== "church_id") {
    const conflictColumn = String(body.onConflict).split(",")[0].trim();
    if (
      TABLE_COLUMNS[table].includes(conflictColumn) &&
      payload[conflictColumn] !== undefined
    ) {
      const [existing] = await db().execute(
        `SELECT ${publicColumns(table, "*")} FROM \`${table}\` WHERE \`${conflictColumn}\` = ? LIMIT 1`,
        [payload[conflictColumn]],
      );
      if (existing[0]) {
        await updateRows(req, table, {
          ...body,
          filters: [
            {
              column: conflictColumn,
              operator: "eq",
              value: payload[conflictColumn],
            },
          ],
          payload,
        });
        const rows = await queryRows(req, table, {
          columns: "*",
          filters: [
            {
              column: conflictColumn,
              operator: "eq",
              value: payload[conflictColumn],
            },
          ],
          orders: [],
          limit: 1,
          offset: 0,
        });
        return rows[0] || null;
      }
    }
  }
  return insertRows(req, table, { ...body, payload });
}

app.get("/health", (_req, res) =>
  res.json({ ok: true, status: "healthy", service: "shema-api" }),
);
app.get("/api/health", (_req, res) =>
  res.json({ ok: true, database: "mysql" }),
);
app.get("/ready", async (_req, res) => {
  try {
    await db().execute("SELECT 1 AS healthy");
    res.json({ ok: true, status: "ready", database: "healthy" });
  } catch {
    res
      .status(503)
      .json({ ok: false, status: "degraded", database: "unavailable" });
  }
});
app.get("/api/ready", async (_req, res) => {
  try {
    await db().execute("SELECT 1 AS healthy");
    res.json({ ok: true, status: "ready", database: "healthy" });
  } catch {
    res
      .status(503)
      .json({ ok: false, status: "degraded", database: "unavailable" });
  }
});

const FIRST_ADMIN_SETUP_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shema first administrator</title><style>body{margin:0;background:#0b1928;color:#f5ead6;font-family:Arial,sans-serif;display:grid;place-items:center;min-height:100vh}main{width:min(440px,calc(100% - 32px));background:#14283a;border:1px solid #2c4a61;border-radius:16px;padding:28px;box-sizing:border-box}h1{margin:0 0 8px;color:#d4af37}p{color:#b4c7d7;line-height:1.5}label{display:block;margin:16px 0 6px}input{width:100%;box-sizing:border-box;padding:12px;border-radius:8px;border:1px solid #41647c;background:#0b1928;color:#fff;font-size:16px}button{width:100%;margin-top:22px;padding:13px;border:0;border-radius:8px;background:#d4af37;color:#111;font-weight:700;font-size:16px;cursor:pointer}#message{margin-top:16px;white-space:pre-wrap;color:#9de0b0}</style></head><body><main><h1>Shema</h1><h2>First Superadmin setup</h2><p>This one-time setup is available only while no Superadmin exists. After success, remove the temporary bootstrap token from cPanel.</p><form id="form"><label>Temporary setup token</label><input name="token" type="password" required autocomplete="off"><label>Full name</label><input name="full_name" value="Administrator" required><label>Email address</label><input name="email" type="email" required autocomplete="email"><label>Password</label><input name="password" type="password" minlength="12" required autocomplete="new-password"><label>Confirm password</label><input name="confirm_password" type="password" minlength="12" required autocomplete="new-password"><button>Create Superadmin</button></form><div id="message"></div><script>form.addEventListener('submit',async event=>{event.preventDefault();message.textContent='Creating account...';const body=Object.fromEntries(new FormData(form));if(body.password!==body.confirm_password){message.textContent='Passwords do not match.';return}try{const response=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const result=await response.json();message.textContent=response.ok?'Superadmin created successfully. You can now sign in to the Shema web application.':(result.error||'Setup failed.');if(response.ok)form.reset()}catch(error){message.textContent='Unable to reach the API.'}})</script></main></body></html>`;

function bootstrapTokenMatches(received) {
  const expected = String(process.env.SHEMA_BOOTSTRAP_ADMIN_TOKEN || "");
  const actual = String(received || "");
  if (!expected || !actual) return false;
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);
  return (
    expectedBuffer.length === actualBuffer.length &&
    timingSafeEqual(expectedBuffer, actualBuffer)
  );
}

async function firstSuperadminExists() {
  const [rows] = await db().execute(
    "SELECT u.id FROM users u JOIN profiles p ON p.id = u.id WHERE p.role = 'super_admin' LIMIT 1",
  );
  return Boolean(rows[0]);
}

app.get("/api/setup/first-superadmin", async (_req, res) => {
  if (
    !process.env.SHEMA_BOOTSTRAP_ADMIN_TOKEN ||
    (await firstSuperadminExists())
  )
    return res.status(404).send("First Superadmin setup is unavailable.");
  res.type("html").send(FIRST_ADMIN_SETUP_PAGE);
});

app.post("/api/setup/first-superadmin", async (req, res) => {
  try {
    if (!process.env.SHEMA_BOOTSTRAP_ADMIN_TOKEN)
      return res
        .status(404)
        .json({ error: "First Superadmin setup is disabled" });
    if (
      !bootstrapTokenMatches(req.body.token) ||
      (await firstSuperadminExists())
    )
      return res
        .status(404)
        .json({ error: "First Superadmin setup is unavailable" });
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const fullName = String(req.body.full_name || "").trim() || "Administrator";
    const password = String(req.body.password || "");
    if (
      !/^\S+@\S+\.\S+$/.test(email) ||
      password.length < 12 ||
      password !== String(req.body.confirm_password || "")
    )
      return res
        .status(400)
        .json({
          error:
            "Enter a valid email and matching password of at least 12 characters",
        });
    const [existing] = await db().execute(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [email],
    );
    if (existing[0])
      return res
        .status(409)
        .json({ error: "A user with this email already exists" });
    const id = newId();
    const connection = await db().getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        "INSERT INTO users (id, email, password_hash, email_confirmed_at, account_status) VALUES (?, ?, ?, NOW(), 'active')",
        [id, email, await passwordHash(password)],
      );
      await connection.execute(
        "INSERT INTO profiles (id, role, full_name) VALUES (?, 'super_admin', ?)",
        [id, fullName],
      );
      await connection.execute(
        "INSERT INTO access_assignments (id, user_id, role_name, scope_type, status, created_by) VALUES (?, ?, 'super_admin', 'platform', 'active', ?)",
        [newId(), id, id],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    res
      .status(201)
      .json({ success: true, message: "Superadmin created successfully" });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message });
  }
});

app.get("/api/events/:eventId/registrations", requireAuth, async (req, res) => {
  try {
    await eventAccess(req.params.eventId, req.user);
    const [rows] = await db().execute(
      `SELECT r.*, CONCAT(COALESCE(m.first_name, ''), ' ', COALESCE(m.last_name, '')) AS member_name
         FROM event_registrations r
         LEFT JOIN church_members m ON m.id = r.member_id
        WHERE r.event_id = ? ORDER BY r.created_at DESC`,
      [req.params.eventId],
    );
    res.json({ data: rows, error: null });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

app.post(
  "/api/events/:eventId/registrations",
  requireAuth,
  async (req, res) => {
    try {
      if (!(await hasPermission(req.user, "events.manage")))
        return res
          .status(403)
          .json({ error: "Permission required: events.manage" });
      const payload = {
        ...req.body,
        member_id: req.body.member_id || null,
        guest_name: req.body.guest_name || null,
        guest_email: req.body.guest_email || null,
        guest_phone: req.body.guest_phone || null,
      };
      const row = await createRegistration({
        eventId: req.params.eventId,
        payload,
        user: req.user,
        request: req,
      });
      res.status(201).json({ data: row, error: null });
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message });
    }
  },
);

app.patch(
  "/api/events/:eventId/registrations/:registrationId",
  requireAuth,
  async (req, res) => {
    try {
      if (!(await hasPermission(req.user, "events.manage")))
        return res
          .status(403)
          .json({ error: "Permission required: events.manage" });
      const event = await eventAccess(req.params.eventId, req.user);
      await assertWorkspaceEntity(
        req.user,
        { churchId: event.church_id, branchId: event.branch_id },
        "write",
      );
      const [existingRows] = await db().execute(
        "SELECT * FROM event_registrations WHERE id = ? AND event_id = ? LIMIT 1",
        [req.params.registrationId, req.params.eventId],
      );
      const existing = existingRows[0];
      if (!existing)
        return res.status(404).json({ error: "Registration not found" });
      const status =
        req.body.status === undefined
          ? existing.status
          : String(req.body.status);
      if (!EVENT_REGISTRATION_STATUSES.has(status))
        return res.status(400).json({ error: "Invalid registration status" });
      const checkedInAt =
        status === "checked_in"
          ? existing.checked_in_at ||
            new Date().toISOString().slice(0, 19).replace("T", " ")
          : null;
      await db().execute(
        "UPDATE event_registrations SET status = ?, checked_in_at = ?, notes = ? WHERE id = ?",
        [
          status,
          checkedInAt,
          req.body.notes === undefined
            ? existing.notes
            : req.body.notes || null,
          existing.id,
        ],
      );
      await writeAuditLog(req, {
        action: "event_registrations.updated",
        entityType: "event_registrations",
        entityId: existing.id,
        churchId: existing.church_id,
        metadata: { status },
      });
      const [rows] = await db().execute(
        "SELECT * FROM event_registrations WHERE id = ? LIMIT 1",
        [existing.id],
      );
      res.json({ data: rows[0], error: null });
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message });
    }
  },
);

app.post("/api/public/events/:eventId/register", async (req, res) => {
  try {
    const payload = {
      guest_name: req.body.guest_name,
      guest_email: req.body.guest_email,
      guest_phone: req.body.guest_phone,
      notes: req.body.notes,
    };
    const row = await createRegistration({
      eventId: req.params.eventId,
      payload,
    });
    res
      .status(201)
      .json({
        data: {
          registration_code: row.registration_code,
          status: row.status,
          event_id: row.event_id,
        },
        error: null,
      });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

function mobilePaging(req) {
  const page = Math.max(1, Number.parseInt(req.query.page || "1", 10) || 1);
  const pageSize = Math.min(
    50,
    Math.max(1, Number.parseInt(req.query.pageSize || "20", 10) || 20),
  );
  return { page, pageSize, offset: (page - 1) * pageSize };
}

function mobileBranchScope(user, column = "branch_id") {
  const ids = user.branch_ids || [];
  if (!ids.length) return { sql: `(${column} IS NULL)`, params: [] };
  return {
    sql: `(${column} IS NULL OR ${column} IN (${ids.map(() => "?").join(", ")}))`,
    params: ids,
  };
}

function mobileTokenHash(token) {
  return createHash("sha256")
    .update(String(token || ""))
    .digest("hex");
}

function mobileOpaqueToken() {
  return randomBytes(32).toString("hex");
}

function mobileCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

async function ensureMobileSettings(churchId) {
  await db().execute(
    "INSERT IGNORE INTO church_mobile_settings (church_id) VALUES (?)",
    [churchId],
  );
  const [rows] = await db().execute(
    "SELECT * FROM church_mobile_settings WHERE church_id = ? LIMIT 1",
    [churchId],
  );
  return rows[0] || null;
}

async function mobileEntitlement(churchId) {
  const [platformRows] = await db().execute(
    "SELECT subscription_enforcement_enabled FROM platform_settings WHERE id = 1 LIMIT 1",
  );
  if (!Number(platformRows[0]?.subscription_enforcement_enabled))
    return { allowed: true, state: "enforcement_disabled" };
  const [rows] = await db().execute(
    `SELECT cs.status, cs.current_period_end, sp.code AS plan_code, sp.name AS plan_name
       FROM church_subscriptions cs
       JOIN subscription_plans sp ON sp.id = cs.plan_id
      WHERE cs.church_id = ? LIMIT 1`,
    [churchId],
  );
  const subscription = rows[0];
  const allowed = Boolean(
    subscription &&
    ["trialing", "active", "grace_period"].includes(
      String(subscription.status),
    ),
  );
  return {
    allowed,
    state: subscription?.status || "unsubscribed",
    subscription: subscription || null,
  };
}

async function mobileContext(req, { allowPending = false } = {}) {
  const user = req.user;
  const requestedChurchId =
    String(
      req.headers["x-shema-church-id"] || req.query.church_id || "",
    ).trim() || null;
  const requestedBranchId =
    String(
      req.headers["x-shema-branch-id"] || req.query.branch_id || "",
    ).trim() || null;
  const membershipParams = [user.id];
  let membershipSql = `
    SELECT cm.id AS membership_id, cm.church_id, cm.branch_id, cm.member_id, cm.membership_role, cm.status AS membership_status,
           c.name, c.slug, c.logo_url, c.primary_color, c.bg_color, c.text_color, c.default_translation, c.org_id, c.platform_status
      FROM church_memberships cm
      JOIN churches c ON c.id = cm.church_id
     WHERE cm.user_id = ?`;
  if (!allowPending) membershipSql += ` AND cm.status = 'active'`;
  if (requestedChurchId) {
    membershipSql += " AND cm.church_id = ?";
    membershipParams.push(requestedChurchId);
  }
  membershipSql += " ORDER BY cm.joined_at ASC";
  const [memberships] = await db().execute(membershipSql, membershipParams);
  let membership =
    memberships.find(
      (item) =>
        item.platform_status === "active" &&
        (!requestedChurchId ? item.church_id === user.church_id : true),
    ) || memberships.find((item) => item.platform_status === "active");
  // Compatibility bridge for existing web accounts created before the
  // explicit church_memberships relation was introduced. New mobile
  // onboarding always creates a real membership row.
  if (!membership && !requestedChurchId && user.church_id) {
    const [legacyChurchRows] = await db().execute(
      "SELECT id, org_id, name, slug, logo_url, primary_color, bg_color, text_color, default_translation, platform_status FROM churches WHERE id = ? LIMIT 1",
      [user.church_id],
    );
    if (legacyChurchRows[0]) {
      membership = {
        membership_id: null,
        church_id: legacyChurchRows[0].id,
        branch_id: null,
        member_id: null,
        membership_role: user.role,
        membership_status: "active",
        ...legacyChurchRows[0],
      };
      memberships.push(membership);
    }
  }
  if (!membership) {
    if (requestedChurchId)
      throw Object.assign(
        new Error(
          "You do not have an active membership in the selected church",
        ),
        { status: 403, code: "MEMBERSHIP_REQUIRED" },
      );
    throw Object.assign(
      new Error("This account is not linked to an active church membership"),
      { status: 403, code: "MEMBERSHIP_REQUIRED" },
    );
  }
  if (requestedBranchId) {
    const [branchRows] = await db().execute(
      "SELECT id, church_id, name, code, address, phone, is_active FROM church_branches WHERE id = ? AND church_id = ? AND is_active = 1 LIMIT 1",
      [requestedBranchId, membership.church_id],
    );
    if (
      !branchRows[0] ||
      (membership.branch_id && membership.branch_id !== requestedBranchId)
    )
      throw Object.assign(
        new Error("The selected branch is not available to this membership"),
        { status: 403, code: "BRANCH_NOT_AVAILABLE" },
      );
    membership.active_branch = branchRows[0];
  } else if (membership.branch_id) {
    const [branchRows] = await db().execute(
      "SELECT id, church_id, name, code, address, phone, is_active FROM church_branches WHERE id = ? AND church_id = ? AND is_active = 1 LIMIT 1",
      [membership.branch_id, membership.church_id],
    );
    membership.active_branch = branchRows[0] || null;
  }
  const settings = await ensureMobileSettings(membership.church_id);
  if (!settings?.mobile_access_enabled)
    throw Object.assign(
      new Error("Mobile access is currently unavailable for this church"),
      { status: 403, code: "CHURCH_ACCESS_DISABLED" },
    );
  const entitlement = await mobileEntitlement(membership.church_id);
  if (!entitlement.allowed)
    throw Object.assign(
      new Error("Mobile access is currently unavailable for this church"),
      { status: 403, code: "SUBSCRIPTION_ACCESS_UNAVAILABLE" },
    );
  return { church: membership, membership, memberships, settings, entitlement };
}

async function mobileChurch(req) {
  return (await mobileContext(req)).church;
}

function mobileError(res, error, fallbackStatus = 400) {
  return res
    .status(error.status || fallbackStatus)
    .json({
      success: false,
      error: {
        code: error.code || "REQUEST_FAILED",
        message: error.message || "Request failed",
      },
    });
}

app.get(
  "/api/churches/:churchId/mobile-settings",
  requireAuth,
  async (req, res) => {
    try {
      if (
        !(await canManageChurch(
          req.user,
          req.params.churchId,
          "churches.manage",
          "read",
        ))
      )
        return res
          .status(403)
          .json({ error: "Permission required: churches.manage" });
      res.json({
        data: await ensureMobileSettings(req.params.churchId),
        error: null,
      });
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message });
    }
  },
);

app.put(
  "/api/churches/:churchId/mobile-settings",
  requireAuth,
  async (req, res) => {
    try {
      if (!(await canManageChurch(req.user, req.params.churchId)))
        return res
          .status(403)
          .json({ error: "Permission required: churches.manage" });
      const allowed = [
        "mobile_access_enabled",
        "public_discoverable",
        "self_registration_enabled",
        "existing_activation_enabled",
        "visitor_registration_enabled",
        "membership_approval_mode",
        "branch_selection_mode",
        "require_email_verification",
        "require_phone_verification",
        "discovery_code",
        "mobile_welcome_message",
        "public_description",
        "cover_image_url",
        "public_contact_email",
        "public_phone",
        "website_url",
        "social_links_json",
        "public_content_mode",
      ];
      const current = await ensureMobileSettings(req.params.churchId);
      const discoveryCode =
        req.body.discovery_code === undefined
          ? current.discovery_code
          : normalizeDiscoveryCode(req.body.discovery_code);
      await assertDiscoveryCodeAvailable(discoveryCode, {
        churchId: req.params.churchId,
      });
      const values = allowed.map((key) =>
        key === "discovery_code"
          ? discoveryCode
          : req.body[key] === undefined
            ? current[key]
            : req.body[key],
      );
      await db().execute(
        `UPDATE church_mobile_settings SET ${allowed.map((key) => `\`${key}\` = ?`).join(", ")} WHERE church_id = ?`,
        [...values, req.params.churchId],
      );
      await writeAuditLog(req, {
        action: "church.mobile_settings.updated",
        entityType: "church_mobile_settings",
        entityId: req.params.churchId,
        churchId: req.params.churchId,
        metadata: {
          changed_fields: allowed.filter((key) => req.body[key] !== undefined),
        },
      });
      res.json({
        data: await ensureMobileSettings(req.params.churchId),
        error: null,
      });
    } catch (error) {
      res
        .status(error.code === "ER_DUP_ENTRY" ? 409 : error.status || 400)
        .json({ error: error.message });
    }
  },
);

app.post(
  "/api/churches/:churchId/mobile-invitations",
  requireAuth,
  async (req, res) => {
    try {
      if (!(await canManageChurch(req.user, req.params.churchId)))
        return res
          .status(403)
          .json({ error: "Permission required: churches.manage" });
      const branchId = String(req.body.branch_id || "").trim() || null;
      if (branchId) {
        const [branchRows] = await db().execute(
          "SELECT id FROM church_branches WHERE id = ? AND church_id = ? AND is_active = 1 LIMIT 1",
          [branchId, req.params.churchId],
        );
        if (!branchRows[0])
          return res
            .status(400)
            .json({
              error: "The selected branch does not belong to this church",
            });
      }
      const rawToken = mobileOpaqueToken();
      const id = newId();
      await db().execute(
        "INSERT INTO church_invitations (id, church_id, branch_id, invitation_token_hash, invitation_type, max_uses, expires_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [
          id,
          req.params.churchId,
          branchId,
          mobileTokenHash(rawToken),
          String(req.body.invitation_type || "membership"),
          req.body.max_uses ? Number(req.body.max_uses) : null,
          req.body.expires_at || null,
          req.user.id,
        ],
      );
      const base = String(
        process.env.MOBILE_INVITE_BASE_URL || "https://join.shema.app/invite",
      ).replace(/\/$/, "");
      await writeAuditLog(req, {
        action: "church.mobile_invitation.created",
        entityType: "church_invitations",
        entityId: id,
        churchId: req.params.churchId,
        metadata: { branch_id: branchId },
      });
      res
        .status(201)
        .json({
          data: {
            id,
            church_id: req.params.churchId,
            branch_id: branchId,
            invitation_token: rawToken,
            invitation_url: `${base}/${rawToken}`,
          },
          error: null,
        });
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message });
    }
  },
);

app.get(
  "/api/churches/:churchId/mobile-invitations",
  requireAuth,
  async (req, res) => {
    try {
      if (
        !(await canManageChurch(
          req.user,
          req.params.churchId,
          "churches.manage",
          "read",
        ))
      )
        return res
          .status(403)
          .json({ error: "Permission required: churches.manage" });
      const [rows] = await db().execute(
        "SELECT id, church_id, branch_id, invitation_type, max_uses, usage_count, expires_at, revoked_at, created_at, last_used_at FROM church_invitations WHERE church_id = ? ORDER BY created_at DESC",
        [req.params.churchId],
      );
      res.json({ data: rows, error: null });
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message });
    }
  },
);

app.delete(
  "/api/churches/:churchId/mobile-invitations/:invitationId",
  requireAuth,
  async (req, res) => {
    try {
      if (!(await canManageChurch(req.user, req.params.churchId)))
        return res
          .status(403)
          .json({ error: "Permission required: churches.manage" });
      const [result] = await db().execute(
        "UPDATE church_invitations SET revoked_at = COALESCE(revoked_at, NOW()) WHERE id = ? AND church_id = ?",
        [req.params.invitationId, req.params.churchId],
      );
      if (!result.affectedRows)
        return res.status(404).json({ error: "Invitation not found" });
      res.json({ data: { revoked: true }, error: null });
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message });
    }
  },
);

app.get(
  "/api/churches/:churchId/membership-applications",
  requireAuth,
  async (req, res) => {
    try {
      if (
        !(await canManageChurch(
          req.user,
          req.params.churchId,
          "members.view",
          "read",
        ))
      )
        return res
          .status(403)
          .json({ error: "Permission required: members.view" });
      const status = String(req.query.status || "").trim();
      const params = [req.params.churchId];
      const statusSql = status ? " AND ma.status = ?" : "";
      if (status) params.push(status);
      const [rows] = await db().execute(
        `SELECT ma.id, ma.user_id, ma.requested_branch_id, ma.member_id, ma.application_reference, ma.application_type, ma.status, ma.submitted_information_json, ma.reviewed_by, ma.reviewed_at, ma.member_visible_message, ma.created_at, ma.updated_at, u.email, p.full_name FROM membership_applications ma JOIN users u ON u.id = ma.user_id LEFT JOIN profiles p ON p.id = ma.user_id WHERE ma.church_id = ?${statusSql} ORDER BY ma.created_at DESC`,
        params,
      );
      res.json({ data: rows, error: null });
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message });
    }
  },
);

app.patch(
  "/api/churches/:churchId/membership-applications/:applicationId",
  requireAuth,
  async (req, res) => {
    try {
      if (
        !(await canManageChurch(
          req.user,
          req.params.churchId,
          "members.manage",
        ))
      )
        return res
          .status(403)
          .json({ error: "Permission required: members.manage" });
      const status = String(req.body.status || "").trim();
      if (
        ![
          "pending",
          "under_review",
          "approved",
          "rejected",
          "withdrawn",
        ].includes(status)
      )
        return res.status(400).json({ error: "Invalid application status" });
      const [rows] = await db().execute(
        "SELECT * FROM membership_applications WHERE id = ? AND church_id = ? LIMIT 1",
        [req.params.applicationId, req.params.churchId],
      );
      const application = rows[0];
      if (!application)
        return res
          .status(404)
          .json({ error: "Membership application not found" });
      await assertWorkspaceEntity(
        req.user,
        {
          churchId: application.church_id,
          branchId:
            req.body.branch_id || application.requested_branch_id || null,
        },
        "write",
      );
      const connection = await db().getConnection();
      try {
        await connection.beginTransaction();
        await connection.execute(
          "UPDATE membership_applications SET status = ?, reviewed_by = ?, reviewed_at = NOW(), member_visible_message = ?, internal_review_notes = COALESCE(?, internal_review_notes) WHERE id = ?",
          [
            status,
            req.user.id,
            req.body.member_visible_message || null,
            req.body.internal_review_notes || null,
            application.id,
          ],
        );
        const branchId =
          req.body.branch_id || application.requested_branch_id || null;
        const relationshipType =
          application.application_type === "associate"
            ? "associate"
            : "primary";
        if (status === "approved") {
          if (relationshipType === "primary") {
            const [existingPrimary] = await connection.execute(
              "SELECT id FROM mobile_church_relationships WHERE user_id = ? AND relationship_type = 'primary' AND status = 'active' AND church_id <> ? LIMIT 1",
              [application.user_id, application.church_id],
            );
            const [legacyPrimary] = await connection.execute(
              "SELECT id FROM church_memberships WHERE user_id = ? AND status = 'active' AND church_id <> ? LIMIT 1",
              [application.user_id, application.church_id],
            );
            if (existingPrimary[0] || legacyPrimary[0])
              throw Object.assign(
                new Error(
                  "This member already has a primary church. Review the application as an associate or transfer request.",
                ),
                { status: 409, code: "PRIMARY_MEMBERSHIP_EXISTS" },
              );
            await connection.execute(
              "UPDATE mobile_church_relationships SET is_primary = 0, updated_at = NOW() WHERE user_id = ? AND is_primary = 1 AND status = 'active'",
              [application.user_id],
            );
          }
          await connection.execute(
            "UPDATE church_members SET status = 'active', branch_id = COALESCE(?, branch_id) WHERE id = ? AND church_id = ?",
            [branchId, application.member_id, application.church_id],
          );
          await connection.execute(
            "INSERT INTO church_memberships (id, church_id, user_id, member_id, branch_id, membership_role, status) VALUES (?, ?, ?, ?, ?, 'member', 'active') ON DUPLICATE KEY UPDATE member_id = VALUES(member_id), branch_id = VALUES(branch_id), status = 'active'",
            [
              newId(),
              application.church_id,
              application.user_id,
              application.member_id,
              branchId,
            ],
          );
          await connection.execute(
            "UPDATE profiles SET church_id = ? WHERE id = ?",
            [application.church_id, application.user_id],
          );
          await connection.execute(
            `INSERT INTO mobile_church_relationships (id, user_id, church_id, branch_id, relationship_type, status, is_primary, source, notes)
          VALUES (?, ?, ?, ?, ?, 'active', ?, 'membership_approval', NULL)
          ON DUPLICATE KEY UPDATE branch_id = VALUES(branch_id), status = 'active', is_primary = VALUES(is_primary), source = VALUES(source), updated_at = NOW()`,
            [
              newId(),
              application.user_id,
              application.church_id,
              branchId,
              relationshipType,
              relationshipType === "primary" ? 1 : 0,
            ],
          );
        }
        if (status === "rejected" || status === "withdrawn") {
          await connection.execute(
            "UPDATE church_members SET status = 'inactive' WHERE id = ? AND church_id = ?",
            [application.member_id, application.church_id],
          );
          await connection.execute(
            "UPDATE mobile_church_relationships SET status = 'former', is_primary = 0, updated_at = NOW() WHERE user_id = ? AND church_id = ? AND relationship_type = ? AND status = 'pending'",
            [application.user_id, application.church_id, relationshipType],
          );
        }
        await connection.commit();
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
      await writeAuditLog(req, {
        action: "membership_application.reviewed",
        entityType: "membership_applications",
        entityId: application.id,
        churchId: application.church_id,
        metadata: { status },
      });
      const [updated] = await db().execute(
        "SELECT id, application_reference, status, member_visible_message, reviewed_at, updated_at FROM membership_applications WHERE id = ? LIMIT 1",
        [application.id],
      );
      res.json({ data: updated[0], error: null });
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message });
    }
  },
);

async function publicMobileChurch(churchId) {
  const [rows] = await db().execute(
    `SELECT c.id, c.org_id, c.name, c.slug, c.logo_url, c.primary_color, c.bg_color, c.text_color,
            c.default_translation, c.platform_status, cms.mobile_access_enabled, cms.public_discoverable, cms.discovery_code,
            cms.self_registration_enabled, cms.membership_approval_mode, cms.branch_selection_mode,
            cms.public_description, cms.cover_image_url, cms.public_contact_email, cms.public_phone,
            cms.website_url, cms.mobile_welcome_message, cms.social_links_json,
            (SELECT b.address FROM church_branches b WHERE b.church_id = c.id AND b.is_active = 1 AND b.discoverable = 1 AND b.address IS NOT NULL ORDER BY b.name LIMIT 1) AS location_label
       FROM churches c
       JOIN church_mobile_settings cms ON cms.church_id = c.id
      WHERE c.id = ? AND c.platform_status = 'active' AND cms.mobile_access_enabled = 1
        AND cms.public_discoverable = 1 LIMIT 1`,
    [churchId],
  );
  if (!rows[0])
    throw Object.assign(new Error("Church not found"), {
      status: 404,
      code: "CHURCH_NOT_FOUND",
    });
  return rows[0];
}

async function publicMobileBranches(churchId) {
  const [rows] = await db().execute(
    `SELECT id, church_id, name, code, address, phone, is_active, discoverable,
            country, region, city, latitude, longitude, timezone
       FROM church_branches
      WHERE church_id = ? AND is_active = 1 AND discoverable = 1
      ORDER BY name ASC`,
    [churchId],
  );
  return rows;
}

async function mobileDiscoveryPayload({
  churchId,
  branchId = null,
  matchType = "church",
  matchedCode = null,
}) {
  const church = await publicMobileChurch(churchId);
  const branches = await publicMobileBranches(church.id);
  const resolvedBranch = branchId
    ? branches.find((branch) => String(branch.id) === String(branchId))
    : branches.length === 1
      ? branches[0]
      : null;
  if (branchId && !resolvedBranch)
    throw Object.assign(
      new Error("That branch is no longer available for mobile discovery"),
      { status: 404, code: "BRANCH_NOT_AVAILABLE" },
    );
  return {
    ...church,
    organisation_id: church.org_id,
    church_id: church.id,
    church_code: church.discovery_code,
    discovery_match_type: matchType,
    matched_code: matchedCode,
    church_status: church.platform_status,
    branch_count: branches.length,
    eligible_branches: branches,
    resolved_branch_id: resolvedBranch?.id || null,
    resolved_branch_name: resolvedBranch?.name || null,
    branch_selection_required: !resolvedBranch && branches.length > 1,
    member_registration_enabled: Boolean(
      Number(church.self_registration_enabled),
    ),
    registration_approval_required:
      String(church.membership_approval_mode || "manual") !== "automatic",
    membership_approval_mode: church.membership_approval_mode || "manual",
    registration_enabled: Boolean(Number(church.self_registration_enabled)),
  };
}

async function issueMobileSession(user, req) {
  const deviceId = String(req.body?.device_id || "").trim() || newId();
  const refreshToken = newRefreshToken();
  await db().execute(
    `INSERT INTO mobile_devices (id, user_id, device_name, platform, push_token, last_seen_at)
     VALUES (?, ?, ?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE last_seen_at = NOW(), revoked_at = NULL`,
    [
      deviceId,
      user.id,
      String(req.body?.device_name || "").trim() || null,
      String(req.body?.platform || "unknown"),
      String(req.body?.push_token || "").trim() || null,
    ],
  );
  const sessionId = newId();
  await db().execute(
    "INSERT INTO mobile_sessions (id, user_id, device_id, refresh_token_hash, expires_at, last_used_at) VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY), NOW())",
    [sessionId, user.id, deviceId, hashRefreshToken(refreshToken)],
  );
  return {
    access_token: issueMobileAccessToken(user),
    refresh_token: refreshToken,
    session_id: sessionId,
  };
}

async function memberForMobileUser(userId, churchId) {
  const [rows] = await db().execute(
    `SELECT m.*, cm.id AS membership_id, cm.branch_id AS membership_branch_id, cm.membership_role, cm.status AS membership_status
       FROM church_memberships cm
       LEFT JOIN church_members m ON m.id = cm.member_id
      WHERE cm.user_id = ? AND cm.church_id = ? LIMIT 1`,
    [userId, churchId],
  );
  return rows[0] || null;
}

function mobileApplicationReference() {
  return `SHEMA-${new Date().getUTCFullYear()}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

const MOBILE_RELATIONSHIP_TYPES = new Set([
  "primary",
  "associate",
  "follow",
  "visitor",
]);

async function mobileRelationshipsForUser(userId) {
  const [rows] = await db().execute(
    `SELECT r.id, r.user_id, r.church_id, r.branch_id, r.relationship_type, r.status,
            r.is_primary, r.source, r.notes, r.created_at, r.updated_at,
            c.name AS church_name, c.slug AS church_slug, c.logo_url,
            c.primary_color, c.bg_color, c.text_color, c.platform_status,
            b.name AS branch_name, b.code AS branch_code
       FROM mobile_church_relationships r
       JOIN churches c ON c.id = r.church_id
       LEFT JOIN church_branches b ON b.id = r.branch_id
      WHERE r.user_id = ?
      ORDER BY r.is_primary DESC, r.updated_at DESC`,
    [userId],
  );
  const known = new Set(rows.map((row) => `${row.church_id}:primary`));
  const [legacyMemberships] = await db().execute(
    `SELECT cm.id, cm.user_id, cm.church_id, cm.branch_id, cm.status,
            cm.joined_at AS created_at, cm.joined_at AS updated_at,
            c.name AS church_name, c.slug AS church_slug, c.logo_url,
            c.primary_color, c.bg_color, c.text_color, c.platform_status,
            b.name AS branch_name, b.code AS branch_code
       FROM church_memberships cm
       JOIN churches c ON c.id = cm.church_id
       LEFT JOIN church_branches b ON b.id = cm.branch_id
      WHERE cm.user_id = ? AND NOT EXISTS (
        SELECT 1 FROM mobile_church_relationships r
         WHERE r.user_id = cm.user_id AND r.church_id = cm.church_id AND r.relationship_type = 'primary'
      )`,
    [userId],
  );
  for (const membership of legacyMemberships) {
    const key = `${membership.church_id}:primary`;
    if (known.has(key)) continue;
    rows.push({
      ...membership,
      relationship_type: "primary",
      is_primary: 1,
      source: "legacy_membership",
      notes: null,
    });
  }
  return rows;
}

async function saveMobileRelationship({
  userId,
  churchId,
  branchId = null,
  relationshipType,
  status = "active",
  isPrimary = false,
  source = "mobile",
  notes = null,
}) {
  if (!MOBILE_RELATIONSHIP_TYPES.has(relationshipType))
    throw Object.assign(
      new Error("That church relationship type is not available"),
      { status: 400, code: "INVALID_RELATIONSHIP_TYPE" },
    );
  const connection = await db().getConnection();
  try {
    await connection.beginTransaction();
    if (isPrimary)
      await connection.execute(
        "UPDATE mobile_church_relationships SET is_primary = 0, updated_at = NOW() WHERE user_id = ? AND is_primary = 1 AND status = 'active'",
        [userId],
      );
    await connection.execute(
      `INSERT INTO mobile_church_relationships
        (id, user_id, church_id, branch_id, relationship_type, status, is_primary, source, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE branch_id = VALUES(branch_id), status = VALUES(status),
         is_primary = VALUES(is_primary), source = VALUES(source), notes = VALUES(notes), updated_at = NOW()`,
      [
        newId(),
        userId,
        churchId,
        branchId,
        relationshipType,
        status,
        isPrimary ? 1 : 0,
        source,
        notes,
      ],
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  const [rows] = await db().execute(
    "SELECT * FROM mobile_church_relationships WHERE user_id = ? AND church_id = ? AND relationship_type = ? LIMIT 1",
    [userId, churchId, relationshipType],
  );
  return rows[0] || null;
}

const LOCATION_CATALOG_TTL_MS = 24 * 60 * 60 * 1000;
let locationCatalogCache = null;
let locationCatalogRequest = null;
const locationCitiesCache = new Map();
let phoneCodeCatalogCache = null;
let phoneCodeCatalogRequest = null;
let countryOptionsCache = null;
let countryOptionsRequest = null;
const LOCAL_COUNTRY_OPTIONS = `Afghanistan|AF|AFN|Asia/Kabul
Albania|AL|ALL|Europe/Tirane
Algeria|DZ|DZD|Africa/Algiers
Angola|AO|AOA|Africa/Luanda
Argentina|AR|ARS|America/Argentina/Buenos_Aires
Australia|AU|AUD|Australia/Sydney
Austria|AT|EUR|Europe/Vienna
Belgium|BE|EUR|Europe/Brussels
Brazil|BR|BRL|America/Sao_Paulo
Cameroon|CM|XAF|Africa/Douala
Canada|CA|CAD|America/Toronto
Chile|CL|CLP|America/Santiago
China|CN|CNY|Asia/Shanghai
Colombia|CO|COP|America/Bogota
Croatia|HR|EUR|Europe/Zagreb
Czechia|CZ|CZK|Europe/Prague
Denmark|DK|DKK|Europe/Copenhagen
Egypt|EG|EGP|Africa/Cairo
Ethiopia|ET|ETB|Africa/Addis_Ababa
Finland|FI|EUR|Europe/Helsinki
France|FR|EUR|Europe/Paris
Germany|DE|EUR|Europe/Berlin
Ghana|GH|GHS|Africa/Accra
Greece|GR|EUR|Europe/Athens
Hungary|HU|HUF|Europe/Budapest
India|IN|INR|Asia/Kolkata
Indonesia|ID|IDR|Asia/Jakarta
Ireland|IE|EUR|Europe/Dublin
Israel|IL|ILS|Asia/Jerusalem
Italy|IT|EUR|Europe/Rome
Jamaica|JM|JMD|America/Jamaica
Japan|JP|JPY|Asia/Tokyo
Kenya|KE|KES|Africa/Nairobi
Malaysia|MY|MYR|Asia/Kuala_Lumpur
Mexico|MX|MXN|America/Mexico_City
Morocco|MA|MAD|Africa/Casablanca
Namibia|NA|NAD|Africa/Windhoek
Netherlands|NL|EUR|Europe/Amsterdam
New Zealand|NZ|NZD|Pacific/Auckland
Nigeria|NG|NGN|Africa/Lagos
Norway|NO|NOK|Europe/Oslo
Pakistan|PK|PKR|Asia/Karachi
Peru|PE|PEN|America/Lima
Philippines|PH|PHP|Asia/Manila
Poland|PL|PLN|Europe/Warsaw
Portugal|PT|EUR|Europe/Lisbon
Qatar|QA|QAR|Asia/Qatar
Romania|RO|RON|Europe/Bucharest
Rwanda|RW|RWF|Africa/Kigali
Saudi Arabia|SA|SAR|Asia/Riyadh
Singapore|SG|SGD|Asia/Singapore
South Africa|ZA|ZAR|Africa/Johannesburg
South Korea|KR|KRW|Asia/Seoul
Spain|ES|EUR|Europe/Madrid
Sweden|SE|SEK|Europe/Stockholm
Switzerland|CH|CHF|Europe/Zurich
Tanzania|TZ|TZS|Africa/Dar_es_Salaam
Thailand|TH|THB|Asia/Bangkok
Turkey|TR|TRY|Europe/Istanbul
Uganda|UG|UGX|Africa/Kampala
Ukraine|UA|UAH|Europe/Kyiv
United Arab Emirates|AE|AED|Asia/Dubai
United Kingdom|GB|GBP|Europe/London
United States|US|USD|America/New_York
Vietnam|VN|VND|Asia/Ho_Chi_Minh
Zambia|ZM|ZMW|Africa/Lusaka
Zimbabwe|ZW|ZWL|Africa/Harare`.split("\n").map((line) => {
  const [name, code, currency, timezone] = line.split("|");
  return { name, code, currency, timezone };
});

// Keep the setup and mobile discovery forms usable when the public catalogue
// is rate-limited or temporarily unavailable. The UI still accepts a manual
// region for countries not represented here.
const LOCAL_REGIONS_BY_COUNTRY = {
  Nigeria: [
    "Abia State", "Adamawa State", "Akwa Ibom State", "Anambra State", "Bauchi State",
    "Bayelsa State", "Benue State", "Borno State", "Cross River State", "Delta State",
    "Ebonyi State", "Edo State", "Ekiti State", "Enugu State", "Gombe State",
    "Imo State", "Jigawa State", "Kaduna State", "Kano State", "Katsina State",
    "Kebbi State", "Kogi State", "Kwara State", "Lagos State", "Nasarawa State",
    "Niger State", "Ogun State", "Ondo State", "Osun State", "Oyo State",
    "Plateau State", "Rivers State", "Sokoto State", "Taraba State",
    "Yobe State", "Zamfara State", "Federal Capital Territory",
  ],
  Ghana: [
    "Ahafo", "Ashanti", "Bono", "Bono East", "Central", "Eastern", "Greater Accra",
    "North East", "Northern", "Oti", "Savannah", "Upper East", "Upper West",
    "Volta", "Western", "Western North",
  ],
  Kenya: [
    "Baringo", "Bomet", "Bungoma", "Busia", "Elgeyo-Marakwet", "Embu", "Garissa",
    "Homa Bay", "Isiolo", "Kajiado", "Kakamega", "Kericho", "Kiambu", "Kilifi",
    "Kirinyaga", "Kisii", "Kisumu", "Kitui", "Kwale", "Laikipia", "Lamu",
    "Machakos", "Makueni", "Mandera", "Marsabit", "Meru", "Migori", "Mombasa",
    "Murang'a", "Nairobi", "Nakuru", "Nandi", "Narok", "Nyamira", "Nyandarua",
    "Nyeri", "Samburu", "Siaya", "Taita-Taveta", "Tana River", "Tharaka-Nithi",
    "Trans Nzoia", "Turkana", "Uasin Gishu", "Vihiga", "Wajir", "West Pokot",
  ],
  "South Africa": [
    "Eastern Cape", "Free State", "Gauteng", "KwaZulu-Natal", "Limpopo",
    "Mpumalanga", "Northern Cape", "North West", "Western Cape",
  ],
  "United Kingdom": [
    "England", "Scotland", "Wales", "Northern Ireland",
  ],
  "United States": [
    "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut",
    "Delaware", "Florida", "Georgia", "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa",
    "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland", "Massachusetts", "Michigan",
    "Minnesota", "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire",
    "New Jersey", "New Mexico", "New York", "North Carolina", "North Dakota", "Ohio",
    "Oklahoma", "Oregon", "Pennsylvania", "Rhode Island", "South Carolina", "South Dakota",
    "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Washington", "West Virginia",
    "Wisconsin", "Wyoming",
  ],
};

async function globalCountryOptions() {
  if (countryOptionsCache && countryOptionsCache.expires_at > Date.now()) return countryOptionsCache.options;
  if (countryOptionsRequest) return countryOptionsRequest;
  countryOptionsRequest = (async () => {
    const response = await fetch(
      "https://restcountries.com/v3.1/all?fields=name,cca2,currencies,timezones",
      { signal: AbortSignal.timeout(8000) },
    );
    if (!response.ok) throw new Error(`Country catalogue returned HTTP ${response.status}`);
    const rows = await response.json();
    const options = (Array.isArray(rows) ? rows : [])
      .map((row) => ({
        name: String(row?.name?.common || "").trim(),
        code: String(row?.cca2 || "").trim().toUpperCase(),
        currency: Object.keys(row?.currencies || {})[0] || "",
        timezone: Array.isArray(row?.timezones) ? String(row.timezones[0] || "") : "",
      }))
      .filter((row) => row.name && /^[A-Z]{2}$/.test(row.code))
      .sort((a, b) => a.name.localeCompare(b.name));
    countryOptionsCache = { expires_at: Date.now() + LOCATION_CATALOG_TTL_MS, options };
    return options.length ? options : LOCAL_COUNTRY_OPTIONS;
  })().finally(() => { countryOptionsRequest = null; });
  return countryOptionsRequest;
}

async function globalPhoneCodeCatalog() {
  if (phoneCodeCatalogCache && phoneCodeCatalogCache.expires_at > Date.now())
    return phoneCodeCatalogCache.codes;
  if (phoneCodeCatalogRequest) return phoneCodeCatalogRequest;
  phoneCodeCatalogRequest = (async () => {
    const response = await fetch(
      "https://restcountries.com/v3.1/all?fields=name,idd",
      { signal: AbortSignal.timeout(8000) },
    );
    if (!response.ok)
      throw new Error(`Phone code catalogue returned HTTP ${response.status}`);
    const rows = await response.json();
    const codes = {};
    for (const row of Array.isArray(rows) ? rows : []) {
      const name = String(row?.name?.common || "").trim();
      const root = String(row?.idd?.root || "").trim();
      const suffixes = Array.isArray(row?.idd?.suffixes)
        ? row.idd.suffixes
        : [];
      if (name && root)
        codes[name] = `${root}${suffixes.length === 1 ? suffixes[0] : ""}`;
    }
    phoneCodeCatalogCache = {
      expires_at: Date.now() + LOCATION_CATALOG_TTL_MS,
      codes,
    };
    return codes;
  })().finally(() => {
    phoneCodeCatalogRequest = null;
  });
  return phoneCodeCatalogRequest;
}

async function globalLocationCatalog() {
  if (locationCatalogCache && locationCatalogCache.expires_at > Date.now())
    return locationCatalogCache;
  if (locationCatalogRequest) return locationCatalogRequest;
  locationCatalogRequest = (async () => {
    const response = await fetch(
      "https://countriesnow.space/api/v0.1/countries/states",
      { signal: AbortSignal.timeout(8000) },
    );
    if (!response.ok)
      throw new Error(
        `Global location catalogue returned HTTP ${response.status}`,
      );
    const payload = await response.json();
    const rows = Array.isArray(payload.data) ? payload.data : [];
    const regionsByCountry = Object.fromEntries(
      rows
        .filter((row) => row?.name)
        .map((row) => [
          String(row.name).trim(),
          (Array.isArray(row.states) ? row.states : [])
            .map((state) => String(state.name || state).trim())
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b)),
        ]),
    );
    locationCatalogCache = {
      expires_at: Date.now() + LOCATION_CATALOG_TTL_MS,
      countries: Object.keys(regionsByCountry).sort((a, b) =>
        a.localeCompare(b),
      ),
      regionsByCountry,
    };
    return locationCatalogCache;
  })().finally(() => {
    locationCatalogRequest = null;
  });
  return locationCatalogRequest;
}

async function globalLocationCities(country, region) {
  const key = `${country.toLowerCase()}::${region.toLowerCase()}`;
  const cached = locationCitiesCache.get(key);
  if (cached && cached.expires_at > Date.now()) return cached.cities;
  const response = await fetch(
    "https://countriesnow.space/api/v0.1/countries/state/cities",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ country, state: region }),
      signal: AbortSignal.timeout(8000),
    },
  );
  if (!response.ok)
    throw new Error(`Global city catalogue returned HTTP ${response.status}`);
  const payload = await response.json();
  const cities = (Array.isArray(payload.data) ? payload.data : [])
    .map((value) => String(value).trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  locationCitiesCache.set(key, {
    expires_at: Date.now() + LOCATION_CATALOG_TTL_MS,
    cities,
  });
  return cities;
}

app.get("/api/mobile/v1/churches", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const country = String(req.query.country || "").trim();
    const region = String(req.query.region || "").trim();
    const city = String(req.query.city || "").trim();
    const page = Math.max(1, Number.parseInt(req.query.page || "1", 10) || 1);
    const pageSize = Math.min(
      30,
      Math.max(1, Number.parseInt(req.query.pageSize || "20", 10) || 20),
    );
    const offset = (page - 1) * pageSize;
    const params = [];
    const conditions = [
      "c.platform_status = 'active'",
      "cms.mobile_access_enabled = 1",
      "cms.public_discoverable = 1",
    ];
    if (q) {
      conditions.push(
        "(c.name LIKE ? OR c.slug LIKE ? OR cms.discovery_code LIKE ? OR EXISTS (SELECT 1 FROM church_branches bq WHERE bq.church_id = c.id AND bq.is_active = 1 AND bq.discoverable = 1 AND (bq.address LIKE ? OR bq.name LIKE ? OR bq.country LIKE ? OR bq.region LIKE ? OR bq.city LIKE ?)))",
      );
      params.push(
        `%${q}%`,
        `%${q.toLowerCase()}%`,
        `%${q.toUpperCase()}%`,
        `%${q}%`,
        `%${q}%`,
        `%${q}%`,
        `%${q}%`,
        `%${q}%`,
      );
    }
    if (country) {
      conditions.push(
        "EXISTS (SELECT 1 FROM church_branches bc WHERE bc.church_id = c.id AND bc.is_active = 1 AND bc.discoverable = 1 AND LOWER(bc.country) = LOWER(?))",
      );
      params.push(country);
    }
    if (region) {
      conditions.push(
        "EXISTS (SELECT 1 FROM church_branches br WHERE br.church_id = c.id AND br.is_active = 1 AND br.discoverable = 1 AND LOWER(br.region) = LOWER(?))",
      );
      params.push(region);
    }
    if (city) {
      conditions.push(
        "EXISTS (SELECT 1 FROM church_branches bcity WHERE bcity.church_id = c.id AND bcity.is_active = 1 AND bcity.discoverable = 1 AND LOWER(bcity.city) = LOWER(?))",
      );
      params.push(city);
    }
    const [rows] = await db().execute(
      `SELECT c.id, c.name, c.slug, c.logo_url, cms.discovery_code, cms.public_description,
              MAX(b.address) AS location_label, COUNT(DISTINCT b.id) AS branch_count
         FROM churches c
         JOIN church_mobile_settings cms ON cms.church_id = c.id
         LEFT JOIN church_branches b ON b.church_id = c.id AND b.is_active = 1 AND b.discoverable = 1
        WHERE ${conditions.join(" AND ")}
        GROUP BY c.id, c.name, c.slug, c.logo_url, cms.discovery_code, cms.public_description
        ORDER BY c.name ASC LIMIT ${pageSize} OFFSET ${offset}`,
      params,
    );
    res.json({
      success: true,
      data: rows,
      meta: {
        page,
        pageSize,
        hasMore: rows.length === pageSize,
        api_version: "v1",
      },
    });
  } catch (error) {
    mobileError(res, error);
  }
});

app.get("/api/mobile/v1/churches/locations", async (req, res) => {
  try {
    const country = String(req.query.country || "").trim();
    const region = String(req.query.region || "").trim();
    const visibility = `c.platform_status = 'active' AND cms.mobile_access_enabled = 1 AND cms.public_discoverable = 1 AND b.is_active = 1 AND b.discoverable = 1`;
    const countryParams = [];
    const regionParams = [];
    if (country) {
      countryParams.push(country);
    }
    if (country) {
      regionParams.push(country);
    }
    if (region) {
      regionParams.push(region);
    }
    const regionFilter = country ? " AND LOWER(b.country) = LOWER(?)" : "";
    const cityFilter = `${country ? " AND LOWER(b.country) = LOWER(?)" : ""}${region ? " AND LOWER(b.region) = LOWER(?)" : ""}`;
    const [databaseCountries] = await db().execute(
      `SELECT DISTINCT TRIM(b.country) AS value
         FROM church_branches b
         JOIN churches c ON c.id = b.church_id
         JOIN church_mobile_settings cms ON cms.church_id = c.id
        WHERE ${visibility} AND b.country IS NOT NULL AND TRIM(b.country) <> ''
        ORDER BY value ASC`,
    );
    const [databaseRegions] = await db().execute(
      `SELECT DISTINCT TRIM(b.region) AS value
         FROM church_branches b
         JOIN churches c ON c.id = b.church_id
         JOIN church_mobile_settings cms ON cms.church_id = c.id
        WHERE ${visibility} AND b.region IS NOT NULL AND TRIM(b.region) <> ''${regionFilter}
        ORDER BY value ASC`,
      regionParams.slice(0, country ? 1 : 0),
    );
    const [databaseCities] = await db().execute(
      `SELECT DISTINCT TRIM(b.city) AS value
         FROM church_branches b
         JOIN churches c ON c.id = b.church_id
         JOIN church_mobile_settings cms ON cms.church_id = c.id
        WHERE ${visibility} AND b.city IS NOT NULL AND TRIM(b.city) <> ''${cityFilter}
        ORDER BY value ASC`,
      [...countryParams, ...(region ? [region] : [])],
    );
    let catalog = null;
    try {
      catalog = await globalLocationCatalog();
    } catch (error) {
      console.warn("Global location catalogue unavailable:", error.message);
    }
    let phoneCodes = {};
    try {
      phoneCodes = await globalPhoneCodeCatalog();
    } catch (error) {
      console.warn("Phone code catalogue unavailable:", error.message);
    }
    let countryOptions = [];
    try {
      countryOptions = await globalCountryOptions();
    } catch (error) {
      console.warn("Country option catalogue unavailable:", error.message);
      countryOptions = LOCAL_COUNTRY_OPTIONS;
    }
    const countries = countryOptions.length
      ? countryOptions.map((item) => item.name)
      : (catalog?.countries?.length
        ? catalog.countries
        : databaseCountries.map((row) => row.value));
    const regions = country
      ? (catalog?.regionsByCountry?.[country]
        || LOCAL_REGIONS_BY_COUNTRY[country]
        || [])
      : databaseRegions.map((row) => row.value);
    let cities = databaseCities.map((row) => row.value);
    if (country && region && catalog) {
      try {
        cities = await globalLocationCities(country, region);
      } catch (error) {
        console.warn("Global city catalogue unavailable:", error.message);
      }
    }
    res.json({
      success: true,
      data: {
        countries,
        country_options: countryOptions.length ? countryOptions : LOCAL_COUNTRY_OPTIONS,
        phone_codes: phoneCodes,
        regions,
        cities,
        source: catalog ? "global_catalogue" : "church_directory",
      },
      error: null,
    });
  } catch (error) {
    mobileError(res, error);
  }
});

app.get("/api/mobile/v1/churches/:churchId", async (req, res) => {
  try {
    const church = await publicMobileChurch(req.params.churchId);
    const branches = await publicMobileBranches(church.id);
    res.json({ success: true, data: { ...church, branches } });
  } catch (error) {
    mobileError(res, error, 404);
  }
});

app.get("/api/mobile/v1/churches/:churchId/branches", async (req, res) => {
  try {
    await publicMobileChurch(req.params.churchId);
    const rows = await publicMobileBranches(req.params.churchId);
    res.json({ success: true, data: rows });
  } catch (error) {
    mobileError(res, error, 404);
  }
});

app.post("/api/mobile/v1/churches/resolve-code", async (req, res) => {
  try {
    const code = normalizeDiscoveryCode(req.body.code);
    if (!code)
      throw Object.assign(new Error("Church code is required"), {
        status: 400,
        code: "VALIDATION_ERROR",
      });
    const [churchRows] = await db().execute(
      "SELECT church_id FROM church_mobile_settings WHERE UPPER(TRIM(discovery_code)) = ? LIMIT 2",
      [code],
    );
    const [branchRows] = await db().execute(
      "SELECT id AS branch_id, church_id, is_active, discoverable FROM church_branches WHERE UPPER(TRIM(code)) = ? LIMIT 2",
      [code],
    );
    if (churchRows.length + branchRows.length > 1)
      throw Object.assign(
        new Error(
          "That discovery code is assigned more than once. Ask a church administrator to correct it.",
        ),
        { status: 409, code: "DISCOVERY_CODE_CONFLICT" },
      );
    if (churchRows[0]) {
      const church = await mobileDiscoveryPayload({
        churchId: churchRows[0].church_id,
        matchType: "church",
        matchedCode: code,
      });
      return res.json({ success: true, data: church });
    }
    if (branchRows[0]) {
      if (
        !Number(branchRows[0].is_active) ||
        !Number(branchRows[0].discoverable)
      )
        throw Object.assign(
          new Error("That branch is not available for mobile discovery"),
          { status: 404, code: "BRANCH_NOT_AVAILABLE" },
        );
      const church = await mobileDiscoveryPayload({
        churchId: branchRows[0].church_id,
        branchId: branchRows[0].branch_id,
        matchType: "branch",
        matchedCode: code,
      });
      return res.json({ success: true, data: church });
    }
    throw Object.assign(new Error("Church or branch code not found"), {
      status: 404,
      code: "CHURCH_NOT_FOUND",
    });
  } catch (error) {
    mobileError(res, error, 404);
  }
});

app.post("/api/mobile/v1/invitations/validate", async (req, res) => {
  try {
    const token = String(req.body.token || "").trim();
    const [rows] = await db().execute(
      `SELECT ci.id, ci.church_id, ci.branch_id, ci.invitation_type, ci.max_uses, ci.usage_count, ci.expires_at,
              c.name AS church_name, c.logo_url, b.name AS branch_name
         FROM church_invitations ci JOIN churches c ON c.id = ci.church_id
         LEFT JOIN church_branches b ON b.id = ci.branch_id
        WHERE ci.invitation_token_hash = ? AND ci.revoked_at IS NULL
          AND (ci.expires_at IS NULL OR ci.expires_at > NOW())
          AND (ci.max_uses IS NULL OR ci.usage_count < ci.max_uses) LIMIT 1`,
      [mobileTokenHash(token)],
    );
    if (!rows[0])
      throw Object.assign(new Error("Invitation is invalid or expired"), {
        status: 400,
        code: "INVITATION_EXPIRED",
      });
    const discovery = await mobileDiscoveryPayload({
      churchId: rows[0].church_id,
      branchId: rows[0].branch_id,
      matchType: rows[0].branch_id ? "branch" : "church",
    });
    res.json({
      success: true,
      data: {
        ...discovery,
        invitation_id: rows[0].id,
        invitation_type: rows[0].invitation_type,
        max_uses: rows[0].max_uses,
        usage_count: rows[0].usage_count,
        expires_at: rows[0].expires_at,
      },
    });
  } catch (error) {
    mobileError(res, error);
  }
});

app.get("/api/mobile/v1/config", async (_req, res) => {
  res.json({
    success: true,
    data: {
      minimum_supported_version: process.env.MOBILE_MIN_VERSION || "1.0.0",
      latest_recommended_version: process.env.MOBILE_LATEST_VERSION || "1.0.0",
      maintenance_mode:
        String(process.env.MOBILE_MAINTENANCE_MODE || "false") === "true",
      support_email: process.env.SHEMA_SUPPORT_EMAIL || null,
      available_features: [
        "church_discovery",
        "events",
        "sermons",
        "announcements",
        "notifications",
        "requests",
        "devices",
      ],
    },
  });
});

app.post("/api/mobile/auth/register", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const password = String(req.body.password || "");
    const confirmPassword = String(
      req.body.confirm_password || req.body.confirmPassword || "",
    );
    const churchId = String(req.body.church_id || "").trim();
    const branchId = String(req.body.branch_id || "").trim() || null;
    const firstName = String(req.body.first_name || "").trim();
    const lastName = String(req.body.last_name || "").trim();
    if (
      !email ||
      !firstName ||
      !lastName ||
      password.length < 8 ||
      password !== confirmPassword ||
      !churchId
    )
      throw Object.assign(
        new Error(
          "Complete the required registration fields and confirm the password",
        ),
        { status: 400, code: "VALIDATION_ERROR" },
      );
    const church = await publicMobileChurch(churchId);
    const settings = await ensureMobileSettings(church.id);
    if (!settings.self_registration_enabled)
      throw Object.assign(
        new Error("Self-registration is not enabled for this church"),
        { status: 403, code: "REGISTRATION_DISABLED" },
      );
    if (branchId) {
      const [branchRows] = await db().execute(
        "SELECT id FROM church_branches WHERE id = ? AND church_id = ? AND is_active = 1 LIMIT 1",
        [branchId, church.id],
      );
      if (!branchRows[0])
        throw Object.assign(new Error("The selected branch is not available"), {
          status: 400,
          code: "BRANCH_NOT_AVAILABLE",
        });
    }
    const [existing] = await db().execute(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [email],
    );
    if (existing[0])
      throw Object.assign(
        new Error("An account already exists for this email"),
        { status: 409, code: "ACCOUNT_EXISTS" },
      );
    const userId = newId();
    const memberId = newId();
    const applicationId = newId();
    const automatic = String(settings.membership_approval_mode) === "automatic";
    const membershipStatus = automatic ? "active" : "pending";
    const applicationStatus = automatic ? "approved" : "pending";
    const connection = await db().getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        "INSERT INTO users (id, email, password_hash, email_confirmed_at) VALUES (?, ?, ?, ?)",
        [
          userId,
          email,
          await passwordHash(password),
          settings.require_email_verification ? null : new Date(),
        ],
      );
      await connection.execute(
        "INSERT INTO profiles (id, church_id, role, full_name) VALUES (?, ?, 'church_member', ?)",
        [
          userId,
          automatic ? church.id : null,
          `${firstName} ${lastName}`.trim(),
        ],
      );
      await connection.execute(
        "INSERT INTO church_members (id, church_id, branch_id, first_name, last_name, phone, email, status, join_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          memberId,
          church.id,
          branchId,
          firstName,
          lastName,
          String(req.body.phone || "").trim() || null,
          email,
          membershipStatus,
          automatic ? new Date() : null,
        ],
      );
      if (automatic)
        await connection.execute(
          "INSERT INTO church_memberships (id, church_id, user_id, member_id, branch_id, membership_role, status) VALUES (?, ?, ?, ?, ?, 'member', 'active')",
          [newId(), church.id, userId, memberId, branchId],
        );
      await connection.execute(
        `INSERT INTO mobile_church_relationships
        (id, user_id, church_id, branch_id, relationship_type, status, is_primary, source, notes)
        VALUES (?, ?, ?, ?, 'primary', ?, ?, 'mobile_registration', NULL)`,
        [
          newId(),
          userId,
          church.id,
          branchId,
          membershipStatus,
          automatic ? 1 : 0,
        ],
      );
      await connection.execute(
        "INSERT INTO membership_applications (id, user_id, church_id, requested_branch_id, member_id, application_reference, application_type, status, submitted_information_json, member_visible_message) VALUES (?, ?, ?, ?, ?, ?, 'new_member', ?, ?, ?)",
        [
          applicationId,
          userId,
          church.id,
          branchId,
          memberId,
          mobileApplicationReference(),
          applicationStatus,
          JSON.stringify({
            first_name: firstName,
            last_name: lastName,
            email,
            phone: req.body.phone || null,
          }),
          automatic
            ? "Your membership is active."
            : "Your membership application is pending church approval.",
        ],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    const user = await userWithProfile(userId);
    const session =
      automatic && !settings.require_email_verification
        ? await issueMobileSession(user, req)
        : null;
    res
      .status(automatic ? 201 : 202)
      .json({
        success: true,
        data: {
          user: session
            ? user
            : {
                id: userId,
                email,
                full_name: `${firstName} ${lastName}`.trim(),
              },
          application_status: applicationStatus,
          membership_status: membershipStatus,
          verification_required: Boolean(settings.require_email_verification),
          ...(session || {}),
        },
      });
  } catch (error) {
    mobileError(res, error);
  }
});

app.post("/api/mobile/auth/change-password", requireAuth, async (req, res) => {
  try {
    const current = String(req.body.current_password || "");
    const next = String(req.body.password || "");
    const confirm = String(
      req.body.confirm_password || req.body.confirmPassword || "",
    );
    const [rows] = await db().execute(
      "SELECT password_hash FROM users WHERE id = ? LIMIT 1",
      [req.user.id],
    );
    if (!rows[0] || !(await passwordMatches(current, rows[0].password_hash)))
      throw Object.assign(new Error("Current password is incorrect"), {
        status: 401,
        code: "INVALID_CREDENTIALS",
      });
    if (next.length < 8 || next !== confirm)
      throw Object.assign(
        new Error("The new passwords must match and be at least 8 characters"),
        { status: 400, code: "VALIDATION_ERROR" },
      );
    await db().execute("UPDATE users SET password_hash = ? WHERE id = ?", [
      await passwordHash(next),
      req.user.id,
    ]);
    await db().execute(
      "UPDATE mobile_sessions SET revoked_at = NOW() WHERE user_id = ?",
      [req.user.id],
    );
    res.json({ success: true, data: { changed: true } });
  } catch (error) {
    mobileError(res, error, 401);
  }
});

app.post("/api/mobile/auth/verify-email", async (req, res) => {
  try {
    const token = String(req.body.token || "").trim();
    const [rows] = await db().execute(
      "SELECT * FROM mobile_auth_tokens WHERE token_hash = ? AND purpose = 'email_verification' AND consumed_at IS NULL AND expires_at > NOW() LIMIT 1",
      [mobileTokenHash(token)],
    );
    if (!rows[0])
      throw Object.assign(
        new Error("Verification token is invalid or expired"),
        { status: 400, code: "TOKEN_INVALID" },
      );
    await db().execute(
      "UPDATE users SET email_confirmed_at = NOW() WHERE id = ?",
      [rows[0].user_id],
    );
    await db().execute(
      "UPDATE mobile_auth_tokens SET consumed_at = NOW() WHERE id = ?",
      [rows[0].id],
    );
    res.json({ success: true, data: { verified: true } });
  } catch (error) {
    mobileError(res, error);
  }
});

app.post("/api/mobile/auth/send-otp", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const [rows] = await db().execute(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [email],
    );
    if (rows[0]) {
      const code = mobileCode();
      await db().execute(
        "INSERT INTO mobile_auth_tokens (id, user_id, email, token_hash, purpose, metadata_json, expires_at) VALUES (?, ?, ?, ?, 'otp', ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))",
        [
          newId(),
          rows[0].id,
          email,
          mobileTokenHash(code),
          JSON.stringify({ channel: req.body.channel || "email" }),
        ],
      );
    }
    res
      .status(202)
      .json({
        success: true,
        data: {
          accepted: true,
          message:
            "If the account is eligible, a verification code will be sent.",
        },
      });
  } catch (error) {
    mobileError(res, error);
  }
});

app.post("/api/mobile/auth/verify-otp", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const code = String(req.body.code || "").trim();
    const [rows] = await db().execute(
      "SELECT * FROM mobile_auth_tokens WHERE email = ? AND token_hash = ? AND purpose = 'otp' AND consumed_at IS NULL AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1",
      [email, mobileTokenHash(code)],
    );
    if (!rows[0])
      throw Object.assign(
        new Error("Verification code is invalid or expired"),
        { status: 400, code: "TOKEN_INVALID" },
      );
    await db().execute(
      "UPDATE mobile_auth_tokens SET consumed_at = NOW() WHERE id = ?",
      [rows[0].id],
    );
    res.json({ success: true, data: { verified: true } });
  } catch (error) {
    mobileError(res, error);
  }
});

app.post("/api/mobile/auth/forgot-password", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const [rows] = await db().execute(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [email],
    );
    if (rows[0]) {
      const token = mobileOpaqueToken();
      await db().execute(
        "INSERT INTO mobile_auth_tokens (id, user_id, email, token_hash, purpose, expires_at) VALUES (?, ?, ?, ?, 'password_reset', DATE_ADD(NOW(), INTERVAL 30 MINUTE))",
        [newId(), rows[0].id, email, mobileTokenHash(token)],
      );
    }
    res
      .status(202)
      .json({
        success: true,
        data: {
          accepted: true,
          message:
            "If the account exists, reset instructions will be sent to the verified contact.",
        },
      });
  } catch (error) {
    mobileError(res, error);
  }
});

app.post("/api/mobile/auth/reset-password", async (req, res) => {
  try {
    const token = String(req.body.token || "").trim();
    const password = String(req.body.password || "");
    const confirm = String(
      req.body.confirm_password || req.body.confirmPassword || "",
    );
    if (!token || password.length < 8 || password !== confirm)
      throw Object.assign(
        new Error("A valid reset token and matching password are required"),
        { status: 400, code: "VALIDATION_ERROR" },
      );
    const [rows] = await db().execute(
      "SELECT * FROM mobile_auth_tokens WHERE token_hash = ? AND purpose = 'password_reset' AND consumed_at IS NULL AND expires_at > NOW() LIMIT 1",
      [mobileTokenHash(token)],
    );
    if (!rows[0])
      throw Object.assign(new Error("Reset token is invalid or expired"), {
        status: 400,
        code: "TOKEN_INVALID",
      });
    await db()
      .getConnection()
      .then(async (connection) => {
        try {
          await connection.beginTransaction();
          await connection.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            [await passwordHash(password), rows[0].user_id],
          );
          await connection.execute(
            "UPDATE mobile_auth_tokens SET consumed_at = NOW() WHERE id = ?",
            [rows[0].id],
          );
          await connection.execute(
            "UPDATE mobile_sessions SET revoked_at = NOW() WHERE user_id = ?",
            [rows[0].user_id],
          );
          await connection.commit();
        } catch (error) {
          await connection.rollback();
          throw error;
        } finally {
          connection.release();
        }
      });
    res.json({ success: true, data: { reset: true } });
  } catch (error) {
    mobileError(res, error);
  }
});

app.get("/api/mobile/v1/me", requireAuth, async (req, res) => {
  try {
    const context = await mobileContext(req);
    const member = await memberForMobileUser(req.user.id, context.church.id);
    res.json({
      data: {
        user: req.user,
        church: context.church,
        membership: context.membership,
        memberships: context.memberships,
        member,
        settings: context.settings,
        entitlement: context.entitlement,
      },
      meta: { api_version: "v1" },
      error: null,
    });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

app.get("/api/mobile/v1/me/relationships", requireAuth, async (req, res) => {
  try {
    const relationships = await mobileRelationshipsForUser(req.user.id);
    res.json({
      success: true,
      data: relationships,
      meta: { api_version: "v1" },
    });
  } catch (error) {
    mobileError(res, error);
  }
});

app.post(
  "/api/mobile/v1/churches/:churchId/relationships",
  requireAuth,
  async (req, res) => {
    try {
      const relationshipType = String(
        req.body.relationship_type || req.body.relationshipType || "",
      )
        .trim()
        .toLowerCase();
      if (!["follow", "visitor"].includes(relationshipType))
        throw Object.assign(
          new Error(
            "Only follow and visitor relationships can be created directly",
          ),
          { status: 400, code: "INVALID_RELATIONSHIP_TYPE" },
        );
      const church = await publicMobileChurch(req.params.churchId);
      const branchId = String(req.body.branch_id || "").trim() || null;
      if (branchId) {
        const [branchRows] = await db().execute(
          "SELECT id FROM church_branches WHERE id = ? AND church_id = ? AND is_active = 1 AND discoverable = 1 LIMIT 1",
          [branchId, church.id],
        );
        if (!branchRows[0])
          throw Object.assign(
            new Error("The selected branch is not available for this church"),
            { status: 400, code: "BRANCH_NOT_AVAILABLE" },
          );
      }
      const relationship = await saveMobileRelationship({
        userId: req.user.id,
        churchId: church.id,
        branchId,
        relationshipType,
        source:
          relationshipType === "follow" ? "mobile_follow" : "mobile_visit",
        notes: String(req.body.notes || "").trim() || null,
      });
      await writeAuditLog(req, {
        action: `mobile.relationship.${relationshipType}`,
        entityType: "mobile_church_relationships",
        entityId: relationship.id,
        churchId: church.id,
        metadata: { branch_id: branchId },
      });
      res
        .status(201)
        .json({ success: true, data: { ...relationship, church } });
    } catch (error) {
      mobileError(res, error);
    }
  },
);

app.delete(
  "/api/mobile/v1/churches/:churchId/relationships/:relationshipType",
  requireAuth,
  async (req, res) => {
    try {
      const relationshipType = String(req.params.relationshipType || "")
        .trim()
        .toLowerCase();
      if (!["follow", "visitor"].includes(relationshipType))
        throw Object.assign(
          new Error(
            "Only follow and visitor relationships can be removed directly",
          ),
          { status: 400, code: "INVALID_RELATIONSHIP_TYPE" },
        );
      const [relationshipRows] = await db().execute(
        "SELECT id FROM mobile_church_relationships WHERE user_id = ? AND church_id = ? AND relationship_type = ? AND status IN ('active', 'pending') LIMIT 1",
        [req.user.id, req.params.churchId, relationshipType],
      );
      if (!relationshipRows[0])
        throw Object.assign(new Error("Church relationship not found"), {
          status: 404,
          code: "RESOURCE_NOT_FOUND",
        });
      await db().execute(
        "UPDATE mobile_church_relationships SET status = 'former', is_primary = 0, updated_at = NOW() WHERE id = ?",
        [relationshipRows[0].id],
      );
      await writeAuditLog(req, {
        action: `mobile.relationship.${relationshipType}.removed`,
        entityType: "mobile_church_relationships",
        entityId: relationshipRows[0].id,
        churchId: req.params.churchId,
      });
      res.json({
        success: true,
        data: {
          removed: true,
          church_id: req.params.churchId,
          relationship_type: relationshipType,
        },
      });
    } catch (error) {
      mobileError(res, error, 404);
    }
  },
);

app.get("/api/mobile/v1/church-context", requireAuth, async (req, res) => {
  try {
    const context = await mobileContext(req);
    res.json({ success: true, data: context });
  } catch (error) {
    mobileError(res, error);
  }
});

app.get("/api/mobile/v1/memberships", requireAuth, async (req, res) => {
  try {
    const [rows] = await db().execute(
      `SELECT cm.id AS membership_id, cm.church_id, cm.branch_id, cm.member_id, cm.membership_role, cm.status,
              cm.joined_at, c.name AS church_name, c.slug, c.logo_url, b.name AS branch_name,
              m.first_name, m.last_name
         FROM church_memberships cm JOIN churches c ON c.id = cm.church_id
         LEFT JOIN church_branches b ON b.id = cm.branch_id
         LEFT JOIN church_members m ON m.id = cm.member_id
        WHERE cm.user_id = ? ORDER BY cm.joined_at ASC`,
      [req.user.id],
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    mobileError(res, error);
  }
});

app.get(
  "/api/mobile/v1/memberships/:membershipId",
  requireAuth,
  async (req, res) => {
    try {
      const [rows] = await db().execute(
        "SELECT cm.*, c.name AS church_name, c.logo_url, b.name AS branch_name FROM church_memberships cm JOIN churches c ON c.id = cm.church_id LEFT JOIN church_branches b ON b.id = cm.branch_id WHERE cm.id = ? AND cm.user_id = ? LIMIT 1",
        [req.params.membershipId, req.user.id],
      );
      if (!rows[0])
        throw Object.assign(new Error("Membership not found"), {
          status: 404,
          code: "RESOURCE_NOT_FOUND",
        });
      res.json({ success: true, data: rows[0] });
    } catch (error) {
      mobileError(res, error, 404);
    }
  },
);

app.post("/api/mobile/v1/memberships/switch", requireAuth, async (req, res) => {
  try {
    const churchId = String(req.body.church_id || "").trim();
    const branchId = String(req.body.branch_id || "").trim() || null;
    const [rows] = await db().execute(
      "SELECT cm.*, c.name AS church_name, c.logo_url, c.platform_status FROM church_memberships cm JOIN churches c ON c.id = cm.church_id WHERE cm.user_id = ? AND cm.church_id = ? AND cm.status = 'active' LIMIT 1",
      [req.user.id, churchId],
    );
    if (!rows[0] || rows[0].platform_status !== "active")
      throw Object.assign(new Error("This membership cannot be selected"), {
        status: 403,
        code: "MEMBERSHIP_REQUIRED",
      });
    if (branchId) {
      const [branchRows] = await db().execute(
        "SELECT id FROM church_branches WHERE id = ? AND church_id = ? AND is_active = 1 LIMIT 1",
        [branchId, churchId],
      );
      if (
        !branchRows[0] ||
        (rows[0].branch_id && rows[0].branch_id !== branchId)
      )
        throw Object.assign(new Error("The selected branch is not available"), {
          status: 403,
          code: "BRANCH_NOT_AVAILABLE",
        });
    }
    await ensureMobileSettings(churchId);
    const entitlement = await mobileEntitlement(churchId);
    if (!entitlement.allowed)
      throw Object.assign(
        new Error("Mobile access is currently unavailable for this church"),
        { status: 403, code: "SUBSCRIPTION_ACCESS_UNAVAILABLE" },
      );
    res.json({
      success: true,
      data: {
        membership: rows[0],
        active_church_id: churchId,
        active_branch_id: branchId || rows[0].branch_id || null,
        entitlement,
      },
      meta: { context_header: "X-Shema-Church-Id" },
    });
  } catch (error) {
    mobileError(res, error);
  }
});

app.get(
  "/api/mobile/v1/membership-applications",
  requireAuth,
  async (req, res) => {
    try {
      const [rows] = await db().execute(
        "SELECT id, church_id, requested_branch_id, member_id, application_reference, application_type, status, submitted_information_json, reviewed_at, member_visible_message, created_at, updated_at FROM membership_applications WHERE user_id = ? ORDER BY created_at DESC",
        [req.user.id],
      );
      res.json({ success: true, data: rows });
    } catch (error) {
      mobileError(res, error);
    }
  },
);

app.get(
  "/api/mobile/v1/membership-applications/:applicationId",
  requireAuth,
  async (req, res) => {
    try {
      const [rows] = await db().execute(
        "SELECT id, church_id, requested_branch_id, member_id, application_reference, application_type, status, submitted_information_json, reviewed_at, member_visible_message, created_at, updated_at FROM membership_applications WHERE id = ? AND user_id = ? LIMIT 1",
        [req.params.applicationId, req.user.id],
      );
      if (!rows[0])
        throw Object.assign(new Error("Membership application not found"), {
          status: 404,
          code: "RESOURCE_NOT_FOUND",
        });
      res.json({ success: true, data: rows[0] });
    } catch (error) {
      mobileError(res, error, 404);
    }
  },
);

app.post("/api/mobile/v1/memberships/apply", requireAuth, async (req, res) => {
  try {
    const churchId = String(req.body.church_id || "").trim();
    const branchId = String(req.body.branch_id || "").trim() || null;
    const applicationType = ["new_member", "associate", "transfer"].includes(
      String(req.body.application_type || "")
        .trim()
        .toLowerCase(),
    )
      ? String(req.body.application_type).trim().toLowerCase()
      : "new_member";
    const [churchRows] = await db().execute(
      "SELECT c.id, c.name FROM churches c JOIN church_mobile_settings cms ON cms.church_id = c.id WHERE c.id = ? AND c.platform_status = 'active' AND cms.mobile_access_enabled = 1 LIMIT 1",
      [churchId],
    );
    if (!churchRows[0])
      throw Object.assign(
        new Error("Church is not available for mobile access"),
        { status: 404, code: "CHURCH_NOT_FOUND" },
      );
    const settings = await ensureMobileSettings(churchId);
    if (!settings.self_registration_enabled)
      throw Object.assign(
        new Error("Membership applications are disabled for this church"),
        { status: 403, code: "REGISTRATION_DISABLED" },
      );
    if (branchId) {
      const [branchRows] = await db().execute(
        "SELECT id FROM church_branches WHERE id = ? AND church_id = ? AND is_active = 1 LIMIT 1",
        [branchId, churchId],
      );
      if (!branchRows[0])
        throw Object.assign(new Error("The selected branch is not available"), {
          status: 400,
          code: "BRANCH_NOT_AVAILABLE",
        });
    }
    const [pending] = await db().execute(
      "SELECT id FROM membership_applications WHERE user_id = ? AND status IN ('pending', 'under_review') ORDER BY created_at DESC",
      [req.user.id],
    );
    if (pending.length >= 3)
      throw Object.assign(
        new Error(
          "You already have three membership applications awaiting review",
        ),
        { status: 409, code: "APPLICATION_LIMIT_REACHED" },
      );
    const [sameChurch] = await db().execute(
      "SELECT id FROM membership_applications WHERE user_id = ? AND church_id = ? AND status IN ('pending', 'under_review') LIMIT 1",
      [req.user.id, churchId],
    );
    if (sameChurch[0])
      throw Object.assign(
        new Error(
          "A membership application is already pending for this church",
        ),
        { status: 409, code: "APPLICATION_EXISTS" },
      );
    if (applicationType === "new_member") {
      const [activeMembership] = await db().execute(
        "SELECT id FROM church_memberships WHERE user_id = ? AND status = 'active' LIMIT 1",
        [req.user.id],
      );
      const [activePrimary] = await db().execute(
        "SELECT id FROM mobile_church_relationships WHERE user_id = ? AND relationship_type = 'primary' AND status = 'active' LIMIT 1",
        [req.user.id],
      );
      if (activeMembership[0] || activePrimary[0])
        throw Object.assign(
          new Error(
            "You already have a primary church. Apply as an associate or transfer member instead.",
          ),
          { status: 409, code: "PRIMARY_MEMBERSHIP_EXISTS" },
        );
    }
    const id = newId();
    const reference = mobileApplicationReference();
    const relationshipType =
      applicationType === "associate" ? "associate" : "primary";
    const connection = await db().getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        "INSERT INTO membership_applications (id, user_id, church_id, requested_branch_id, application_reference, application_type, status, submitted_information_json, member_visible_message) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)",
        [
          id,
          req.user.id,
          churchId,
          branchId,
          reference,
          applicationType,
          JSON.stringify(req.body.information || {}),
          "Your membership application has been submitted for review.",
        ],
      );
      await connection.execute(
        `INSERT INTO mobile_church_relationships (id, user_id, church_id, branch_id, relationship_type, status, is_primary, source, notes)
        VALUES (?, ?, ?, ?, ?, 'pending', 0, 'membership_application', ?)
        ON DUPLICATE KEY UPDATE branch_id = VALUES(branch_id), status = 'pending', source = VALUES(source), notes = VALUES(notes), updated_at = NOW()`,
        [
          newId(),
          req.user.id,
          churchId,
          branchId,
          relationshipType,
          String(req.body.notes || "").trim() || null,
        ],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    res
      .status(201)
      .json({
        success: true,
        data: {
          id,
          application_reference: reference,
          application_type: applicationType,
          status: "pending",
          church_id: churchId,
          branch_id: branchId,
          relationship_type: relationshipType,
        },
      });
  } catch (error) {
    mobileError(res, error);
  }
});

function maskedContact(value) {
  const text = String(value || "");
  if (text.includes("@")) {
    const [name, domain] = text.split("@");
    return `${name.slice(0, 2)}***@${domain}`;
  }
  return text.length > 4 ? `${text.slice(0, 3)}***${text.slice(-2)}` : "***";
}

app.post("/api/mobile/v1/memberships/activation/start", async (req, res) => {
  try {
    const churchId = String(req.body.church_id || "").trim();
    const identifier = String(req.body.identifier || "").trim();
    if (!churchId || !identifier)
      throw Object.assign(
        new Error("Church and activation identifier are required"),
        { status: 400, code: "VALIDATION_ERROR" },
      );
    await ensureMobileSettings(churchId);
    const [matches] = await db().execute(
      "SELECT id, branch_id, email, phone FROM church_members WHERE church_id = ? AND status IN ('active', 'pending') AND (email = ? OR phone = ? OR membership_number = ?) LIMIT 2",
      [churchId, identifier.toLowerCase(), identifier, identifier],
    );
    if (matches.length === 1) {
      const member = matches[0];
      const [userRows] = await db().execute(
        "SELECT id FROM users WHERE email = ? LIMIT 1",
        [String(member.email || "").toLowerCase()],
      );
      const code = mobileCode();
      await db().execute(
        "INSERT INTO membership_activation_challenges (id, user_id, church_id, branch_id, member_id, challenge_type, contact_hint, code_hash, expires_at) VALUES (?, ?, ?, ?, ?, 'activation', ?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))",
        [
          newId(),
          userRows[0]?.id || null,
          churchId,
          member.branch_id || null,
          member.id,
          maskedContact(member.email || member.phone),
          mobileTokenHash(code),
        ],
      );
    }
    res
      .status(202)
      .json({
        success: true,
        data: {
          accepted: true,
          message:
            "If an eligible membership is found, a verification challenge will be sent to the verified contact.",
        },
      });
  } catch (error) {
    mobileError(res, error);
  }
});

app.post("/api/mobile/v1/memberships/activation/verify", async (req, res) => {
  try {
    const churchId = String(req.body.church_id || "").trim();
    const code = String(req.body.code || "").trim();
    const [rows] = await db().execute(
      "SELECT * FROM membership_activation_challenges WHERE church_id = ? AND code_hash = ? AND consumed_at IS NULL AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1",
      [churchId, mobileTokenHash(code)],
    );
    if (!rows[0])
      throw Object.assign(
        new Error("Activation challenge is invalid or expired"),
        { status: 400, code: "TOKEN_INVALID" },
      );
    let userId = rows[0].user_id;
    const memberRows = await db().execute(
      "SELECT first_name, last_name, email FROM church_members WHERE id = ? LIMIT 1",
      [rows[0].member_id],
    );
    const member = memberRows[0][0];
    const connection = await db().getConnection();
    try {
      await connection.beginTransaction();
      if (!userId) {
        const email = String(req.body.email || member?.email || "")
          .trim()
          .toLowerCase();
        const password = String(req.body.password || "");
        if (!email || password.length < 8)
          throw Object.assign(
            new Error(
              "Email and a new password are required to activate this membership",
            ),
            { status: 400, code: "VALIDATION_ERROR" },
          );
        userId = newId();
        await connection.execute(
          "INSERT INTO users (id, email, password_hash, email_confirmed_at) VALUES (?, ?, ?, NOW())",
          [userId, email, await passwordHash(password)],
        );
        await connection.execute(
          "INSERT INTO profiles (id, church_id, role, full_name) VALUES (?, ?, 'church_member', ?)",
          [
            userId,
            churchId,
            `${member?.first_name || ""} ${member?.last_name || ""}`.trim(),
          ],
        );
      }
      const [existing] = await connection.execute(
        "SELECT id FROM church_memberships WHERE user_id = ? AND church_id = ? LIMIT 1",
        [userId, churchId],
      );
      if (!existing[0])
        await connection.execute(
          "INSERT INTO church_memberships (id, church_id, user_id, member_id, branch_id, membership_role, status) VALUES (?, ?, ?, ?, ?, 'member', 'active')",
          [newId(), churchId, userId, rows[0].member_id, rows[0].branch_id],
        );
      await connection.execute(
        `INSERT INTO mobile_church_relationships
        (id, user_id, church_id, branch_id, relationship_type, status, is_primary, source, notes)
        VALUES (?, ?, ?, ?, 'primary', 'active', 1, 'membership_activation', NULL)
        ON DUPLICATE KEY UPDATE branch_id = VALUES(branch_id), status = 'active', is_primary = 1, source = VALUES(source), updated_at = NOW()`,
        [newId(), userId, churchId, rows[0].branch_id],
      );
      await connection.execute(
        "UPDATE membership_activation_challenges SET consumed_at = NOW(), user_id = ? WHERE id = ?",
        [userId, rows[0].id],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    const user = await userWithProfile(userId);
    res.json({ success: true, data: { user, activated: true } });
  } catch (error) {
    mobileError(res, error);
  }
});

app.get("/api/mobile/v1/dashboard", requireAuth, async (req, res) => {
  try {
    const context = await mobileContext(req);
    const branchScope = mobileBranchScope(req.user, "e.branch_id");
    const [events] = await db().execute(
      `SELECT e.id, e.title, e.description, e.event_type, e.starts_at, e.ends_at, e.location, e.branch_id, e.registration_enabled, e.registration_capacity, e.registration_deadline FROM church_events e WHERE e.church_id = ? AND e.status = 'scheduled' AND e.starts_at >= NOW() AND ${branchScope.sql} ORDER BY e.starts_at ASC LIMIT 5`,
      [context.church.id, ...branchScope.params],
    );
    const [announcements] = await db().execute(
      "SELECT id, title, body, publish_at, expires_at, branch_id FROM church_announcements WHERE church_id = ? AND status = 'published' AND (publish_at IS NULL OR publish_at <= NOW()) AND (expires_at IS NULL OR expires_at > NOW()) ORDER BY COALESCE(publish_at, created_at) DESC LIMIT 5",
      [context.church.id],
    );
    const [sermons] = await db().execute(
      "SELECT id, title, preacher, sermon_date, published_at FROM sermons WHERE church_id = ? AND status = 'published' ORDER BY sermon_date DESC, created_at DESC LIMIT 5",
      [context.church.id],
    );
    const [notifications] = await db().execute(
      "SELECT COUNT(*) AS unread_count FROM notifications WHERE recipient_user_id = ? AND read_at IS NULL",
      [req.user.id],
    );
    const [requests] = await db().execute(
      "SELECT id, request_type, subject, status, updated_at FROM member_requests WHERE requester_user_id = ? ORDER BY updated_at DESC LIMIT 5",
      [req.user.id],
    );
    res.json({
      success: true,
      data: {
        context,
        events,
        announcements,
        sermons,
        unread_notification_count: Number(notifications[0]?.unread_count || 0),
        recent_requests: requests,
      },
    });
  } catch (error) {
    mobileError(res, error);
  }
});

app.get("/api/mobile/v1/events", requireAuth, async (req, res) => {
  try {
    const church = await mobileChurch(req);
    const { page, pageSize, offset } = mobilePaging(req);
    const scope = mobileBranchScope(req.user, "e.branch_id");
    const [rows] = await db().execute(
      `SELECT e.id, e.church_id, e.branch_id, e.title, e.description, e.event_type, e.starts_at, e.ends_at, e.location, e.status, e.registration_enabled, e.registration_capacity, e.waitlist_enabled, e.registration_deadline FROM church_events e WHERE e.church_id = ? AND e.status = 'scheduled' AND e.starts_at >= NOW() AND ${scope.sql} ORDER BY e.starts_at ASC LIMIT ${pageSize} OFFSET ${offset}`,
      [church.id, ...scope.params],
    );
    res.json({
      data: rows,
      meta: {
        page,
        pageSize,
        hasMore: rows.length === pageSize,
        api_version: "v1",
      },
      error: null,
    });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

async function mobileEvent(req, eventId) {
  const context = await mobileContext(req);
  const params = [eventId, context.church.id];
  let branchClause = "1=1";
  if (context.membership.branch_id) {
    branchClause = "(e.branch_id IS NULL OR e.branch_id = ?)";
    params.push(context.membership.branch_id);
  }
  const [rows] = await db().execute(
    `SELECT e.* FROM church_events e WHERE e.id = ? AND e.church_id = ? AND ${branchClause} LIMIT 1`,
    params,
  );
  if (!rows[0])
    throw Object.assign(
      new Error("Event not found or outside your church access"),
      { status: 404, code: "RESOURCE_NOT_FOUND" },
    );
  return { event: rows[0], context };
}

app.get("/api/mobile/v1/events/:eventId", requireAuth, async (req, res) => {
  try {
    const { event, context } = await mobileEvent(req, req.params.eventId);
    const [registration] = await db().execute(
      "SELECT id, registration_code, status, checked_in_at, notes, created_at FROM event_registrations WHERE event_id = ? AND (member_id = ? OR guest_email = ?) AND status <> 'cancelled' ORDER BY created_at DESC LIMIT 1",
      [event.id, context.membership.member_id || null, req.user.email],
    );
    const [program] = await db().execute(
      "SELECT id, sequence_no, title, item_type, duration_minutes, status FROM event_program_items WHERE event_id = ? ORDER BY sequence_no ASC",
      [event.id],
    );
    res.json({
      success: true,
      data: { ...event, registration: registration[0] || null, program },
    });
  } catch (error) {
    mobileError(res, error, 404);
  }
});

app.get(
  "/api/mobile/v1/events/:eventId/program",
  requireAuth,
  async (req, res) => {
    try {
      const { event } = await mobileEvent(req, req.params.eventId);
      const [rows] = await db().execute(
        "SELECT id, sequence_no, title, item_type, duration_minutes, status FROM event_program_items WHERE event_id = ? ORDER BY sequence_no ASC",
        [event.id],
      );
      res.json({ success: true, data: rows });
    } catch (error) {
      mobileError(res, error, 404);
    }
  },
);

app.get(
  "/api/mobile/v1/events/:eventId/registration",
  requireAuth,
  async (req, res) => {
    try {
      const { event, context } = await mobileEvent(req, req.params.eventId);
      const [rows] = await db().execute(
        "SELECT id, registration_code, status, checked_in_at, notes, created_at, updated_at FROM event_registrations WHERE event_id = ? AND (member_id = ? OR guest_email = ?) AND status <> 'cancelled' ORDER BY created_at DESC LIMIT 1",
        [event.id, context.membership.member_id || null, req.user.email],
      );
      res.json({ success: true, data: rows[0] || null });
    } catch (error) {
      mobileError(res, error, 404);
    }
  },
);

app.get(
  "/api/mobile/v1/me/event-registrations",
  requireAuth,
  async (req, res) => {
    try {
      const context = await mobileContext(req);
      const { page, pageSize, offset } = mobilePaging(req);
      const [rows] = await db().execute(
        `SELECT r.id, r.event_id, r.registration_code, r.status, r.checked_in_at, r.created_at, e.title, e.starts_at, e.ends_at, e.location, e.branch_id FROM event_registrations r JOIN church_events e ON e.id = r.event_id WHERE r.church_id = ? AND (r.member_id = ? OR r.guest_email = ?) ORDER BY e.starts_at DESC LIMIT ${pageSize} OFFSET ${offset}`,
        [
          context.church.id,
          context.membership.member_id || null,
          req.user.email,
        ],
      );
      res.json({
        success: true,
        data: rows,
        meta: { page, pageSize, hasMore: rows.length === pageSize },
      });
    } catch (error) {
      mobileError(res, error);
    }
  },
);

app.post(
  "/api/mobile/v1/events/:eventId/cancel-registration",
  requireAuth,
  async (req, res) => {
    try {
      const { event, context } = await mobileEvent(req, req.params.eventId);
      const [rows] = await db().execute(
        "SELECT id FROM event_registrations WHERE event_id = ? AND (member_id = ? OR guest_email = ?) AND status IN ('registered', 'waitlisted') ORDER BY created_at DESC LIMIT 1",
        [event.id, context.membership.member_id || null, req.user.email],
      );
      if (!rows[0])
        throw Object.assign(new Error("Registration not found"), {
          status: 404,
          code: "RESOURCE_NOT_FOUND",
        });
      await db().execute(
        "UPDATE event_registrations SET status = 'cancelled' WHERE id = ?",
        [rows[0].id],
      );
      res.json({
        success: true,
        data: { id: rows[0].id, status: "cancelled" },
      });
    } catch (error) {
      mobileError(res, error, 404);
    }
  },
);

app.get("/api/mobile/v1/announcements", requireAuth, async (req, res) => {
  try {
    const church = await mobileChurch(req);
    const { page, pageSize, offset } = mobilePaging(req);
    const scope = mobileBranchScope(req.user, "a.branch_id");
    const [rows] = await db().execute(
      `SELECT a.id, a.church_id, a.branch_id, a.title, a.body, a.publish_at, a.expires_at, a.created_at FROM church_announcements a WHERE a.church_id = ? AND a.status = 'published' AND (a.publish_at IS NULL OR a.publish_at <= NOW()) AND (a.expires_at IS NULL OR a.expires_at > NOW()) AND ${scope.sql} ORDER BY COALESCE(a.publish_at, a.created_at) DESC LIMIT ${pageSize} OFFSET ${offset}`,
      [church.id, ...scope.params],
    );
    res.json({
      data: rows,
      meta: {
        page,
        pageSize,
        hasMore: rows.length === pageSize,
        api_version: "v1",
      },
      error: null,
    });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

app.get("/api/mobile/v1/sermons", requireAuth, async (req, res) => {
  try {
    const church = await mobileChurch(req);
    const { page, pageSize, offset } = mobilePaging(req);
    const scope = mobileBranchScope(req.user, "s.branch_id");
    const [sermonRows] = await db().execute(
      `SELECT s.id, s.church_id, s.branch_id, s.title, s.preacher, s.sermon_date, s.published_at FROM sermons s WHERE s.church_id = ? AND s.status = 'published' AND ${scope.sql} ORDER BY s.sermon_date DESC, s.created_at DESC LIMIT ${pageSize} OFFSET ${offset}`,
      [church.id, ...scope.params],
    );
    const ids = sermonRows.map((item) => item.id);
    let mediaRows = [];
    let transcriptRows = [];
    if (ids.length) {
      const placeholders = ids.map(() => "?").join(", ");
      [mediaRows] = await db().execute(
        `SELECT id, sermon_id, media_type, file_name, mime_type, storage_url, duration_seconds, published_at FROM sermon_media WHERE sermon_id IN (${placeholders}) AND publication_status = 'published' AND processing_status = 'ready' ORDER BY created_at DESC`,
        ids,
      );
      [transcriptRows] = await db().execute(
        `SELECT id, sermon_id, media_id, transcript_text, language_code, approved_at FROM sermon_transcripts WHERE sermon_id IN (${placeholders}) AND status = 'approved' ORDER BY created_at DESC`,
        ids,
      );
    }
    const mediaBySermon = new Map();
    const transcriptsBySermon = new Map();
    for (const item of mediaRows)
      mediaBySermon.set(item.sermon_id, [
        ...(mediaBySermon.get(item.sermon_id) || []),
        item,
      ]);
    for (const item of transcriptRows)
      transcriptsBySermon.set(item.sermon_id, [
        ...(transcriptsBySermon.get(item.sermon_id) || []),
        item,
      ]);
    res.json({
      data: sermonRows.map((item) => ({
        ...item,
        media: (mediaBySermon.get(item.id) || []).map((media) => ({
          ...media,
          storage_url: `/api/media/${media.id}`,
        })),
        transcripts: transcriptsBySermon.get(item.id) || [],
      })),
      meta: {
        page,
        pageSize,
        hasMore: sermonRows.length === pageSize,
        api_version: "v1",
      },
      error: null,
    });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

async function mobileSermon(req, sermonId) {
  const context = await mobileContext(req);
  const params = [sermonId, context.church.id];
  let branchClause = "1=1";
  if (context.membership.branch_id) {
    branchClause = "(s.branch_id IS NULL OR s.branch_id = ?)";
    params.push(context.membership.branch_id);
  }
  const [rows] = await db().execute(
    `SELECT s.id, s.church_id, s.branch_id, s.title, s.preacher, s.sermon_date, s.published_at, s.notes FROM sermons s WHERE s.id = ? AND s.church_id = ? AND s.status = 'published' AND ${branchClause} LIMIT 1`,
    params,
  );
  if (!rows[0])
    throw Object.assign(
      new Error("Sermon not found or outside your church access"),
      { status: 404, code: "RESOURCE_NOT_FOUND" },
    );
  return { sermon: rows[0], context };
}

app.get("/api/mobile/v1/sermons/:sermonId", requireAuth, async (req, res) => {
  try {
    const { sermon } = await mobileSermon(req, req.params.sermonId);
    const [media] = await db().execute(
      "SELECT id, media_type, file_name, mime_type, storage_url, duration_seconds, published_at FROM sermon_media WHERE sermon_id = ? AND publication_status = 'published' AND processing_status = 'ready' ORDER BY created_at DESC",
      [sermon.id],
    );
    const [transcripts] = await db().execute(
      "SELECT id, media_id, transcript_text, language_code, approved_at FROM sermon_transcripts WHERE sermon_id = ? AND status = 'approved' ORDER BY created_at DESC",
      [sermon.id],
    );
    res.json({
      success: true,
      data: {
        ...sermon,
        media: media.map((item) => ({
          ...item,
          storage_url: `/api/media/${item.id}`,
        })),
        transcripts,
      },
    });
  } catch (error) {
    mobileError(res, error, 404);
  }
});

app.get(
  "/api/mobile/v1/sermons/:sermonId/transcript",
  requireAuth,
  async (req, res) => {
    try {
      const { sermon } = await mobileSermon(req, req.params.sermonId);
      const [rows] = await db().execute(
        "SELECT id, media_id, transcript_text, language_code, approved_at FROM sermon_transcripts WHERE sermon_id = ? AND status = 'approved' ORDER BY created_at DESC",
        [sermon.id],
      );
      res.json({ success: true, data: rows });
    } catch (error) {
      mobileError(res, error, 404);
    }
  },
);

app.get(
  "/api/mobile/v1/sermons/:sermonId/media",
  requireAuth,
  async (req, res) => {
    try {
      const { sermon } = await mobileSermon(req, req.params.sermonId);
      const [rows] = await db().execute(
        "SELECT id, media_type, file_name, mime_type, storage_url, duration_seconds, published_at FROM sermon_media WHERE sermon_id = ? AND publication_status = 'published' AND processing_status = 'ready' ORDER BY created_at DESC",
        [sermon.id],
      );
      res.json({
        success: true,
        data: rows.map((item) => ({
          ...item,
          storage_url: `/api/media/${item.id}`,
        })),
      });
    } catch (error) {
      mobileError(res, error, 404);
    }
  },
);

app.get("/api/mobile/v1/notifications", requireAuth, async (req, res) => {
  try {
    const context = await mobileContext(req);
    const { page, pageSize, offset } = mobilePaging(req);
    const [rows] = await db().execute(
      `SELECT * FROM notifications WHERE recipient_user_id = ? AND (church_id IS NULL OR church_id = ?) ORDER BY created_at DESC LIMIT ${pageSize} OFFSET ${offset}`,
      [req.user.id, context.church.id],
    );
    res.json({
      data: rows,
      meta: {
        page,
        pageSize,
        hasMore: rows.length === pageSize,
        api_version: "v1",
      },
      error: null,
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get(
  "/api/mobile/v1/notifications/unread-count",
  requireAuth,
  async (req, res) => {
    try {
      const context = await mobileContext(req);
      const [rows] = await db().execute(
        "SELECT COUNT(*) AS count FROM notifications WHERE recipient_user_id = ? AND (church_id IS NULL OR church_id = ?) AND read_at IS NULL",
        [req.user.id, context.church.id],
      );
      res.json({
        success: true,
        data: { unread_count: Number(rows[0]?.count || 0) },
      });
    } catch (error) {
      mobileError(res, error);
    }
  },
);

app.get(
  "/api/mobile/v1/notifications/:notificationId",
  requireAuth,
  async (req, res) => {
    try {
      const context = await mobileContext(req);
      const [rows] = await db().execute(
        "SELECT * FROM notifications WHERE id = ? AND recipient_user_id = ? AND (church_id IS NULL OR church_id = ?) LIMIT 1",
        [req.params.notificationId, req.user.id, context.church.id],
      );
      if (!rows[0])
        throw Object.assign(new Error("Notification not found"), {
          status: 404,
          code: "RESOURCE_NOT_FOUND",
        });
      res.json({ success: true, data: rows[0] });
    } catch (error) {
      mobileError(res, error, 404);
    }
  },
);

app.post(
  "/api/mobile/v1/notifications/read-all",
  requireAuth,
  async (req, res) => {
    try {
      const context = await mobileContext(req);
      const [result] = await db().execute(
        "UPDATE notifications SET read_at = COALESCE(read_at, NOW()) WHERE recipient_user_id = ? AND (church_id IS NULL OR church_id = ?)",
        [req.user.id, context.church.id],
      );
      res.json({ success: true, data: { marked: result.affectedRows } });
    } catch (error) {
      mobileError(res, error);
    }
  },
);

app.post(
  "/api/mobile/v1/notifications/:notificationId/read",
  requireAuth,
  async (req, res) => {
    try {
      const context = await mobileContext(req);
      const [result] = await db().execute(
        "UPDATE notifications SET read_at = COALESCE(read_at, NOW()) WHERE id = ? AND recipient_user_id = ? AND (church_id IS NULL OR church_id = ?)",
        [req.params.notificationId, req.user.id, context.church.id],
      );
      if (!result.affectedRows)
        return res.status(404).json({ error: "Notification not found" });
      res.json({
        data: { id: req.params.notificationId, read: true },
        error: null,
      });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },
);

app.get("/api/mobile/v1/requests", requireAuth, async (req, res) => {
  try {
    const context = await mobileContext(req);
    const { page, pageSize, offset } = mobilePaging(req);
    const [rows] = await db().execute(
      `SELECT id, church_id, branch_id, request_type, subject, details, priority, status, resolution_notes, resolved_at, created_at, updated_at FROM member_requests WHERE requester_user_id = ? AND church_id = ? ORDER BY created_at DESC LIMIT ${pageSize} OFFSET ${offset}`,
      [req.user.id, context.church.id],
    );
    res.json({
      data: rows,
      meta: {
        page,
        pageSize,
        hasMore: rows.length === pageSize,
        api_version: "v1",
      },
      error: null,
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post("/api/mobile/v1/requests", requireAuth, async (req, res) => {
  try {
    const context = await mobileContext(req);
    const row = {
      id: newId(),
      church_id: context.church.id,
      branch_id: req.body.branch_id || context.membership.branch_id || null,
      member_id: context.membership.member_id || null,
      requester_user_id: req.user.id,
      request_type: req.body.request_type || "general",
      subject: req.body.subject,
      details: req.body.details || null,
      priority: req.body.priority || "normal",
      status: "new",
    };
    await validateMemberRequestPayload(row, {
      ...req.user,
      church_id: context.church.id,
    });
    await db().execute(
      "INSERT INTO member_requests (id, church_id, branch_id, member_id, requester_user_id, request_type, subject, details, priority, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [
        row.id,
        row.church_id,
        row.branch_id,
        row.member_id,
        row.requester_user_id,
        row.request_type,
        row.subject,
        row.details,
        row.priority,
        row.status,
      ],
    );
    await writeAuditLog(req, {
      action: "member_requests.created",
      entityType: "member_requests",
      entityId: row.id,
      churchId: row.church_id,
      metadata: { source: "mobile_api" },
    });
    res.status(201).json({ data: row, error: null });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

app.get("/api/mobile/v1/request-types", requireAuth, async (_req, res) => {
  res.json({
    success: true,
    data: [
      { code: "prayer", label: "Prayer request" },
      { code: "pastoral_visit", label: "Pastoral visit" },
      { code: "counselling", label: "Counselling" },
      { code: "membership", label: "Membership" },
      { code: "benevolence", label: "Benevolence" },
      { code: "general", label: "Other request" },
    ],
  });
});

async function mobileRequest(req, requestId) {
  const [rows] = await db().execute(
    "SELECT id, church_id, branch_id, request_type, subject, details, priority, status, resolution_notes, resolved_at, created_at, updated_at FROM member_requests WHERE id = ? AND requester_user_id = ? LIMIT 1",
    [requestId, req.user.id],
  );
  if (!rows[0])
    throw Object.assign(new Error("Request not found"), {
      status: 404,
      code: "RESOURCE_NOT_FOUND",
    });
  return rows[0];
}

app.get("/api/mobile/v1/requests/:requestId", requireAuth, async (req, res) => {
  try {
    const request = await mobileRequest(req, req.params.requestId);
    const [messages] = await db().execute(
      "SELECT id, message, created_at FROM member_request_messages WHERE request_id = ? AND visibility = 'member' ORDER BY created_at ASC",
      [request.id],
    );
    res.json({ success: true, data: { ...request, messages } });
  } catch (error) {
    mobileError(res, error, 404);
  }
});

app.get(
  "/api/mobile/v1/requests/:requestId/timeline",
  requireAuth,
  async (req, res) => {
    try {
      const request = await mobileRequest(req, req.params.requestId);
      const [rows] = await db().execute(
        "SELECT id, message, created_at FROM member_request_messages WHERE request_id = ? AND visibility = 'member' ORDER BY created_at ASC",
        [request.id],
      );
      res.json({ success: true, data: rows });
    } catch (error) {
      mobileError(res, error, 404);
    }
  },
);

app.post(
  "/api/mobile/v1/requests/:requestId/replies",
  requireAuth,
  async (req, res) => {
    try {
      const request = await mobileRequest(req, req.params.requestId);
      const message = String(req.body.message || "").trim();
      if (!message)
        throw Object.assign(new Error("Reply message is required"), {
          status: 400,
          code: "VALIDATION_ERROR",
        });
      const id = newId();
      await db().execute(
        "INSERT INTO member_request_messages (id, request_id, sender_user_id, message, visibility) VALUES (?, ?, ?, ?, 'member')",
        [id, request.id, req.user.id, message],
      );
      res
        .status(201)
        .json({ success: true, data: { id, request_id: request.id, message } });
    } catch (error) {
      mobileError(res, error, 404);
    }
  },
);

app.post(
  "/api/mobile/v1/events/:eventId/register",
  requireAuth,
  async (req, res) => {
    try {
      const context = await mobileContext(req);
      const [members] = await db().execute(
        "SELECT id FROM church_members WHERE church_id = ? AND (id = ? OR email = ?) LIMIT 1",
        [
          context.church.id,
          context.membership.member_id || null,
          req.user.email,
        ],
      );
      const payload = members[0]
        ? {
            member_id: members[0].id,
            branch_id: context.membership.branch_id || null,
            notes: req.body.notes || null,
          }
        : {
            guest_name: req.user.full_name || req.user.email,
            guest_email: req.user.email,
            notes: req.body.notes || null,
          };
      const row = await createRegistration({
        eventId: req.params.eventId,
        payload,
        user: { ...req.user, church_id: context.church.id },
        request: req,
      });
      res
        .status(201)
        .json({
          data: {
            registration_code: row.registration_code,
            status: row.status,
            event_id: row.event_id,
          },
          error: null,
        });
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message });
    }
  },
);

app.post("/api/mobile/v1/me/devices", requireAuth, async (req, res) => {
  try {
    const pushToken = String(req.body.push_token || "").trim() || null;
    let deviceId = req.body.device_id || null;
    if (deviceId) {
      await db().execute(
        "UPDATE mobile_devices SET device_name = ?, platform = ?, push_token = ?, last_seen_at = NOW(), revoked_at = NULL WHERE id = ? AND user_id = ?",
        [
          req.body.device_name || null,
          req.body.platform || "unknown",
          pushToken,
          deviceId,
          req.user.id,
        ],
      );
    } else {
      const [existing] = pushToken
        ? await db().execute(
            "SELECT id FROM mobile_devices WHERE user_id = ? AND push_token = ? LIMIT 1",
            [req.user.id, pushToken],
          )
        : [[]];
      deviceId = existing[0]?.id || newId();
      if (existing[0])
        await db().execute(
          "UPDATE mobile_devices SET device_name = ?, platform = ?, last_seen_at = NOW(), revoked_at = NULL WHERE id = ? AND user_id = ?",
          [
            req.body.device_name || null,
            req.body.platform || "unknown",
            deviceId,
            req.user.id,
          ],
        );
      else
        await db().execute(
          "INSERT INTO mobile_devices (id, user_id, device_name, platform, push_token, last_seen_at) VALUES (?, ?, ?, ?, ?, NOW())",
          [
            deviceId,
            req.user.id,
            req.body.device_name || null,
            req.body.platform || "unknown",
            pushToken,
          ],
        );
    }
    const [rows] = await db().execute(
      "SELECT id, device_name, platform, last_seen_at, revoked_at, created_at FROM mobile_devices WHERE id = ? AND user_id = ? LIMIT 1",
      [deviceId, req.user.id],
    );
    res.status(201).json({ data: rows[0], error: null });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.delete(
  "/api/mobile/v1/me/devices/:deviceId",
  requireAuth,
  async (req, res) => {
    try {
      await db().execute(
        "UPDATE mobile_devices SET revoked_at = NOW() WHERE id = ? AND user_id = ?",
        [req.params.deviceId, req.user.id],
      );
      res.json({ data: { revoked: true }, error: null });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },
);

app.get("/api/mobile/v1/me/devices", requireAuth, async (req, res) => {
  try {
    const [rows] = await db().execute(
      "SELECT id, device_name, platform, last_seen_at, revoked_at, created_at FROM mobile_devices WHERE user_id = ? ORDER BY last_seen_at DESC, created_at DESC",
      [req.user.id],
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    mobileError(res, error);
  }
});

app.patch(
  "/api/mobile/v1/me/devices/:deviceId",
  requireAuth,
  async (req, res) => {
    try {
      const [result] = await db().execute(
        "UPDATE mobile_devices SET device_name = COALESCE(?, device_name), platform = COALESCE(?, platform), push_token = COALESCE(?, push_token), last_seen_at = NOW(), revoked_at = NULL WHERE id = ? AND user_id = ?",
        [
          req.body.device_name || null,
          req.body.platform || null,
          req.body.push_token || null,
          req.params.deviceId,
          req.user.id,
        ],
      );
      if (!result.affectedRows)
        throw Object.assign(new Error("Device not found"), {
          status: 404,
          code: "RESOURCE_NOT_FOUND",
        });
      const [rows] = await db().execute(
        "SELECT id, device_name, platform, last_seen_at, revoked_at, created_at FROM mobile_devices WHERE id = ? AND user_id = ? LIMIT 1",
        [req.params.deviceId, req.user.id],
      );
      res.json({ success: true, data: rows[0] });
    } catch (error) {
      mobileError(res, error, 404);
    }
  },
);

app.patch("/api/mobile/v1/me", requireAuth, async (req, res) => {
  try {
    const fullName =
      req.body.full_name === undefined
        ? null
        : String(req.body.full_name || "").trim();
    if (req.body.email !== undefined)
      throw Object.assign(
        new Error("Email changes require a verified account-security flow"),
        { status: 400, code: "VERIFICATION_REQUIRED" },
      );
    if (fullName !== null && !fullName)
      throw Object.assign(new Error("Full name cannot be empty"), {
        status: 400,
        code: "VALIDATION_ERROR",
      });
    if (fullName !== null)
      await db().execute("UPDATE profiles SET full_name = ? WHERE id = ?", [
        fullName,
        req.user.id,
      ]);
    const context = await mobileContext(req);
    const member = await memberForMobileUser(req.user.id, context.church.id);
    if (member?.id)
      await db().execute(
        "UPDATE church_members SET phone = COALESCE(?, phone), address = COALESCE(?, address), date_of_birth = COALESCE(?, date_of_birth) WHERE id = ? AND church_id = ?",
        [
          req.body.phone || null,
          req.body.address || null,
          req.body.date_of_birth || null,
          member.id,
          context.church.id,
        ],
      );
    res.json({
      success: true,
      data: {
        user: await userWithProfile(req.user.id),
        member: await memberForMobileUser(req.user.id, context.church.id),
      },
    });
  } catch (error) {
    mobileError(res, error);
  }
});

app.get("/api/mobile/v1/me/preferences", requireAuth, async (req, res) => {
  try {
    const [rows] = await db().execute(
      "SELECT * FROM notification_preferences WHERE user_id = ? ORDER BY notification_type",
      [req.user.id],
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    mobileError(res, error);
  }
});

app.patch("/api/mobile/v1/me/preferences", requireAuth, async (req, res) => {
  try {
    const type = String(req.body.notification_type || "general");
    await db().execute(
      "INSERT INTO notification_preferences (user_id, notification_type, in_app_enabled, email_enabled, sms_enabled, push_enabled) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE in_app_enabled = VALUES(in_app_enabled), email_enabled = VALUES(email_enabled), sms_enabled = VALUES(sms_enabled), push_enabled = VALUES(push_enabled)",
      [
        req.user.id,
        type,
        req.body.in_app_enabled === false ? 0 : 1,
        req.body.email_enabled ? 1 : 0,
        req.body.sms_enabled ? 1 : 0,
        req.body.push_enabled ? 1 : 0,
      ],
    );
    const [rows] = await db().execute(
      "SELECT * FROM notification_preferences WHERE user_id = ? AND notification_type = ? LIMIT 1",
      [req.user.id, type],
    );
    res.json({ success: true, data: rows[0] });
  } catch (error) {
    mobileError(res, error);
  }
});

app.post(
  "/api/mobile/v1/me/account-deletion-request",
  requireAuth,
  async (req, res) => {
    try {
      const [existing] = await db().execute(
        "SELECT id FROM member_account_deletion_requests WHERE user_id = ? AND status = 'requested' LIMIT 1",
        [req.user.id],
      );
      if (existing[0])
        return res.json({
          success: true,
          data: { id: existing[0].id, status: "requested" },
        });
      const id = newId();
      await db().execute(
        "INSERT INTO member_account_deletion_requests (id, user_id, reason) VALUES (?, ?, ?)",
        [id, req.user.id, String(req.body.reason || "").trim() || null],
      );
      res
        .status(201)
        .json({ success: true, data: { id, status: "requested" } });
    } catch (error) {
      mobileError(res, error);
    }
  },
);

app.get("/api/communications/context", requireAuth, async (req, res) => {
  try {
    if (!(await hasPermission(req.user, "notifications.manage")))
      return res.status(403).json({ error: "Permission required: notifications.manage" });
    const [recipients, churches, branches, groups] = await Promise.all([
      notificationRecipients(req.user),
      db().execute(
        `SELECT c.id, c.name, c.org_id AS organisation_id
           FROM churches c
          WHERE ${req.user.active_workspace?.type === "organisation" ? "c.org_id = ?" : "c.id = ?"}
          ORDER BY c.name`,
        [req.user.active_workspace?.type === "organisation" ? req.user.active_workspace.organisation_id : req.user.active_workspace?.church_id],
      ).then(([rows]) => rows),
      db().execute(
        `SELECT b.id, b.name, b.church_id, c.name AS church_name
           FROM church_branches b JOIN churches c ON c.id = b.church_id
          WHERE ${req.user.active_workspace?.type === "organisation" ? "c.org_id = ?" : req.user.active_workspace?.type === "branch" ? "b.id = ?" : "b.church_id = ?"}
          ORDER BY c.name, b.name`,
        [req.user.active_workspace?.type === "organisation" ? req.user.active_workspace.organisation_id : req.user.active_workspace?.type === "branch" ? req.user.active_workspace.branch_id : req.user.active_workspace?.church_id],
      ).then(([rows]) => rows),
      db().execute(
        `SELECT g.id, g.name, g.group_type, g.church_id, g.branch_id, c.name AS church_name,
                (SELECT COUNT(*) FROM church_group_members gm WHERE gm.group_id = g.id AND gm.status = 'active') AS member_count
           FROM church_groups g JOIN churches c ON c.id = g.church_id
          WHERE ${req.user.active_workspace?.type === "organisation" ? "c.org_id = ?" : req.user.active_workspace?.type === "branch" ? "g.branch_id = ?" : "g.church_id = ?"}
            AND g.status = 'active'
          ORDER BY c.name, g.group_type, g.name`,
        [req.user.active_workspace?.type === "organisation" ? req.user.active_workspace.organisation_id : req.user.active_workspace?.type === "branch" ? req.user.active_workspace.branch_id : req.user.active_workspace?.church_id],
      ).then(([rows]) => rows),
    ]);
    res.json({ data: { recipients, churches, branches, groups, channels: [{ id: "in_app", label: "Web in-app notifications", enabled: true }] }, error: null });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

app.get("/api/communications/overview", requireAuth, async (req, res) => {
  try {
    if (!(await hasPermission(req.user, "notifications.manage")))
      return res.status(403).json({ error: "Permission required: notifications.manage" });
    const scope = await communicationScopeWhere(req.user);
    const [summaryRows] = await db().execute(
      `SELECT status, COUNT(*) AS count FROM communications WHERE ${scope.sql} GROUP BY status`,
      scope.params,
    );
    const [deliveryRows] = await db().execute(
      `SELECT cr.status, COUNT(*) AS count
         FROM communication_recipients cr JOIN communications c ON c.id = cr.communication_id
        WHERE ${scope.sql.replace(/organisation_id|church_id/g, (column) => `c.${column}`)}
        GROUP BY cr.status`,
      scope.params,
    );
    const [recent] = await db().execute(
      `SELECT c.id, c.subject, c.category, c.priority, c.status, c.scheduled_at, c.sent_at, c.created_at,
              COUNT(cr.id) AS recipient_count
         FROM communications c LEFT JOIN communication_recipients cr ON cr.communication_id = c.id
        WHERE ${scope.sql.replace(/organisation_id|church_id/g, (column) => `c.${column}`)}
        GROUP BY c.id ORDER BY c.created_at DESC LIMIT 5`,
      scope.params,
    );
    const [scheduled] = await db().execute(
      `SELECT c.id, c.subject, c.status, c.scheduled_at, c.created_at
         FROM communications c
        WHERE ${scope.sql.replace(/organisation_id|church_id/g, (column) => `c.${column}`)} AND c.status = 'scheduled'
        ORDER BY c.scheduled_at ASC LIMIT 5`,
      scope.params,
    );
    const [unreadRows] = await db().execute(
      "SELECT COUNT(*) AS count FROM notifications WHERE recipient_user_id = ? AND read_at IS NULL",
      [req.user.id],
    );
    const summary = Object.fromEntries(summaryRows.map((row) => [row.status, Number(row.count)]));
    const deliveries = Object.fromEntries(deliveryRows.map((row) => [row.status, Number(row.count)]));
    res.json({ data: { summary, deliveries, recent, scheduled, unread_count: Number(unreadRows[0]?.count || 0) }, error: null });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

app.get("/api/communications/templates", requireAuth, async (req, res) => {
  try {
    if (!(await hasPermission(req.user, "notifications.manage")))
      return res.status(403).json({ error: "Permission required: notifications.manage" });
    const scope = await communicationScopeWhere(req.user);
    const [rows] = await db().execute(
      `SELECT * FROM communication_templates WHERE ${scope.sql.replace(/organisation_id|church_id/g, (column) => `communication_templates.${column}`)} ORDER BY name LIMIT 200`,
      scope.params,
    );
    res.json({ data: rows, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message }); }
});

app.post("/api/communications/templates", requireAuth, async (req, res) => {
  try {
    if (!(await hasPermission(req.user, "notifications.manage")))
      return res.status(403).json({ error: "Permission required: notifications.manage" });
    const name = String(req.body.name || "").trim();
    const subject = String(req.body.subject || "").trim();
    const body = String(req.body.body || "").trim();
    if (!name || !subject || !body) return res.status(400).json({ error: "Template name, subject and message are required" });
    const scope = communicationScope(req.user);
    const row = { id: newId(), organisation_id: scope.organisationId, church_id: scope.churchId, created_by: req.user.id, name, category: String(req.body.category || "general"), subject, body };
    await db().execute(
      `INSERT INTO communication_templates (id, organisation_id, church_id, created_by, name, category, subject, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [row.id, row.organisation_id, row.church_id, row.created_by, row.name, row.category, row.subject, row.body],
    );
    res.status(201).json({ data: row, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message }); }
});

app.get("/api/communications/deliveries", requireAuth, async (req, res) => {
  try {
    if (!(await hasPermission(req.user, "notifications.manage")))
      return res.status(403).json({ error: "Permission required: notifications.manage" });
    const scope = await communicationScopeWhere(req.user);
    const status = String(req.query.status || "").trim();
    const params = [...scope.params];
    const where = status ? `${scope.sql.replace(/organisation_id|church_id/g, (column) => `c.${column}`)} AND cr.status = ?` : scope.sql.replace(/organisation_id|church_id/g, (column) => `c.${column}`);
    if (status) params.push(status);
    const [rows] = await db().execute(
      `SELECT cr.id, cr.communication_id, cr.recipient_user_id, cr.channel, cr.status, cr.failure_reason, cr.delivered_at, cr.read_at, cr.created_at, c.subject, u.email, p.full_name
         FROM communication_recipients cr JOIN communications c ON c.id = cr.communication_id
         JOIN users u ON u.id = cr.recipient_user_id JOIN profiles p ON p.id = u.id
        WHERE ${where} ORDER BY cr.created_at DESC LIMIT 300`,
      params,
    );
    res.json({ data: rows, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message }); }
});

app.get("/api/communications", requireAuth, async (req, res) => {
  try {
    if (!(await hasPermission(req.user, "notifications.manage")))
      return res.status(403).json({ error: "Permission required: notifications.manage" });
    const scope = await communicationScopeWhere(req.user);
    const status = String(req.query.status || "").trim();
    const params = [...scope.params];
    const where = status ? `${scope.sql} AND c.status = ?` : scope.sql;
    if (status) params.push(status);
    const [rows] = await db().execute(
      `SELECT c.*, COUNT(cr.id) AS recipient_count
         FROM communications c LEFT JOIN communication_recipients cr ON cr.communication_id = c.id
        WHERE ${where} GROUP BY c.id ORDER BY c.created_at DESC LIMIT 200`,
      params,
    );
    res.json({ data: rows, error: null });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

app.post("/api/communications", requireAuth, async (req, res) => {
  try {
    if (!(await hasPermission(req.user, "notifications.manage")))
      return res.status(403).json({ error: "Permission required: notifications.manage" });
    const subject = String(req.body.subject || "").trim();
    const body = String(req.body.body || "").trim();
    const audiences = Array.isArray(req.body.audiences) ? req.body.audiences : [];
    const status = String(req.body.status || "draft").toLowerCase();
    if (!subject || !body) return res.status(400).json({ error: "Subject and message are required" });
    if (!audiences.length && status !== "draft") return res.status(400).json({ error: "Select at least one audience" });
    if (!["draft", "scheduled", "send"].includes(status)) return res.status(400).json({ error: "Invalid communication status" });
    const scope = communicationScope(req.user);
    const communication = {
      id: newId(), organisation_id: scope.organisationId, church_id: scope.churchId, branch_id: scope.branchId,
      created_by: req.user.id, subject, body,
      category: String(req.body.category || "general"), priority: String(req.body.priority || "normal"),
      channels: Array.isArray(req.body.channels) && req.body.channels.length ? req.body.channels : ["in_app"],
      status: status === "send" ? "queued" : status,
      scheduled_at: req.body.scheduled_at ? new Date(req.body.scheduled_at) : null,
    };
    if (communication.status === "scheduled" && !communication.scheduled_at)
      return res.status(400).json({ error: "Choose a delivery date and time" });
    await db().execute(
      `INSERT INTO communications (id, organisation_id, church_id, branch_id, created_by, subject, body, category, priority, status, channels_json, scheduled_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [communication.id, communication.organisation_id, communication.church_id, communication.branch_id, communication.created_by, communication.subject, communication.body, communication.category, communication.priority, communication.status, JSON.stringify(communication.channels), communication.scheduled_at],
    );
    for (const audience of audiences)
      await db().execute(
        `INSERT IGNORE INTO communication_audiences (id, communication_id, audience_type, target_id, include_mode) VALUES (?, ?, ?, ?, ?)`,
        [newId(), communication.id, String(audience.type || audience.audience_type || ""), String(audience.target_id || audience.targetId || "") || null, String(audience.include_mode || audience.mode || "include")],
      );
    if (status === "send") {
      const result = await dispatchCommunication(req.user, { ...communication, channels: communication.channels }, audiences);
      return res.status(201).json({ data: { communication: { ...communication, status: "sent" }, recipient_count: result.recipients.length }, error: null });
    }
    res.status(201).json({ data: { communication, recipient_count: 0 }, error: null });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

app.get("/api/notifications/inbox", requireAuth, async (req, res) => {
  try {
    const [rows] = await db().execute(
      "SELECT * FROM notifications WHERE recipient_user_id = ? ORDER BY created_at DESC LIMIT 100",
      [req.user.id],
    );
    const [unreadRows] = await db().execute(
      "SELECT COUNT(*) AS count FROM notifications WHERE recipient_user_id = ? AND read_at IS NULL",
      [req.user.id],
    );
    res.json({
      data: {
        notifications: rows,
        unread_count: Number(unreadRows[0]?.count || 0),
      },
      error: null,
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get("/api/notifications/recipients", requireAuth, async (req, res) => {
  try {
    if (!(await hasPermission(req.user, "notifications.manage")))
      return res
        .status(403)
        .json({ error: "Permission required: notifications.manage" });
    res.json({ data: await notificationRecipients(req.user), error: null });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

app.post("/api/notifications/send", requireAuth, async (req, res) => {
  try {
    if (!(await hasPermission(req.user, "notifications.manage")))
      return res
        .status(403)
        .json({ error: "Permission required: notifications.manage" });
    const recipientId = String(req.body.recipient_user_id || "");
    const recipients = await notificationRecipients(req.user);
    const recipient = recipients.find((item) => item.id === recipientId);
    if (!recipient)
      return res
        .status(403)
        .json({ error: "The recipient is outside your access scope" });
    const row = {
      id: newId(),
      church_id: recipient.church_id || req.user.church_id || null,
      branch_id: req.body.branch_id || null,
      recipient_user_id: recipient.id,
      notification_type: String(req.body.notification_type || "general"),
      title: String(req.body.title || "").trim(),
      body: String(req.body.body || "").trim(),
      link_url: String(req.body.link_url || "").trim() || null,
    };
    await assertWorkspaceEntity(req.user, row, "write");
    await validateNotificationPayload(row);
    await db().execute(
      "INSERT INTO notifications (id, church_id, branch_id, recipient_user_id, notification_type, title, body, link_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [
        row.id,
        row.church_id,
        row.branch_id,
        row.recipient_user_id,
        row.notification_type,
        row.title,
        row.body,
        row.link_url,
      ],
    );
    await queueNotificationDeliveries(row);
    await writeAuditLog(req, {
      action: "notifications.created",
      entityType: "notifications",
      entityId: row.id,
      churchId: row.church_id,
      metadata: {
        recipient_user_id: row.recipient_user_id,
        notification_type: row.notification_type,
      },
    });
    res.status(201).json({ data: row, error: null });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

app.get("/api/notifications/preferences", requireAuth, async (req, res) => {
  try {
    const [rows] = await db().execute(
      "SELECT * FROM notification_preferences WHERE user_id = ? ORDER BY notification_type",
      [req.user.id],
    );
    const existing = new Map(
      rows.map((item) => [item.notification_type, item]),
    );
    res.json({
      data: NOTIFICATION_TYPES.map(
        (type) =>
          existing.get(type) || {
            user_id: req.user.id,
            notification_type: type,
            in_app_enabled: 1,
            email_enabled: 0,
            sms_enabled: 0,
            push_enabled: 0,
          },
      ),
      error: null,
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.put("/api/notifications/preferences", requireAuth, async (req, res) => {
  try {
    const type = String(req.body.notification_type || "general");
    if (!NOTIFICATION_TYPES.includes(type))
      return res.status(400).json({ error: "Invalid notification type" });
    const values = [
      req.user.id,
      type,
      req.body.in_app_enabled ? 1 : 0,
      req.body.email_enabled ? 1 : 0,
      req.body.sms_enabled ? 1 : 0,
      req.body.push_enabled ? 1 : 0,
    ];
    await db().execute(
      `INSERT INTO notification_preferences (user_id, notification_type, in_app_enabled, email_enabled, sms_enabled, push_enabled)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE in_app_enabled = VALUES(in_app_enabled), email_enabled = VALUES(email_enabled), sms_enabled = VALUES(sms_enabled), push_enabled = VALUES(push_enabled)`,
      values,
    );
    const [rows] = await db().execute(
      "SELECT * FROM notification_preferences WHERE user_id = ? AND notification_type = ? LIMIT 1",
      [req.user.id, type],
    );
    res.json({ data: rows[0], error: null });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get("/api/notifications/outbox", requireAuth, async (req, res) => {
  try {
    if (!(await hasPermission(req.user, "notifications.manage")))
      return res
        .status(403)
        .json({ error: "Permission required: notifications.manage" });
    const [rows] = await db().execute(
      "SELECT status, channel, COUNT(*) AS count FROM notification_deliveries GROUP BY status, channel ORDER BY channel, status",
    );
    res.json({ data: rows, error: null });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post("/api/notifications/outbox/process", requireAuth, async (req, res) => {
  try {
    if (!(await hasPermission(req.user, "notifications.manage")))
      return res
        .status(403)
        .json({ error: "Permission required: notifications.manage" });
    res.json({
      data: {
        processed: await processNotificationOutbox(
          Math.min(100, Number(req.body.limit || 25)),
        ),
      },
      error: null,
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.patch(
  "/api/notifications/:notificationId/read",
  requireAuth,
  async (req, res) => {
    try {
      const [result] = await db().execute(
        "UPDATE notifications SET read_at = COALESCE(read_at, NOW()) WHERE id = ? AND recipient_user_id = ?",
        [req.params.notificationId, req.user.id],
      );
      if (!result.affectedRows)
        return res.status(404).json({ error: "Notification not found" });
      res.json({
        data: { id: req.params.notificationId, read_at: true },
        error: null,
      });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },
);

app.post("/api/mobile/auth/login", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const [rows] = await db().execute(
      "SELECT * FROM users WHERE email = ? LIMIT 1",
      [email],
    );
    const userRow = rows[0];
    if (
      !userRow ||
      !(await passwordMatches(
        String(req.body.password || ""),
        userRow.password_hash,
      ))
    )
      return res.status(401).json({ error: "Email or password is incorrect" });
    const user = await userWithProfile(userRow.id);
    if (req.body.church_id) {
      const [membershipRows] = await db().execute(
        "SELECT id FROM church_memberships WHERE user_id = ? AND church_id = ? AND status = 'active' LIMIT 1",
        [user.id, req.body.church_id],
      );
      if (!membershipRows[0])
        return res
          .status(403)
          .json({
            error:
              "This account does not have an active membership in the selected church",
          });
    }
    res.json({
      data: { user, ...(await issueMobileSession(user, req)) },
      error: null,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/api/mobile/auth/refresh", async (req, res) => {
  try {
    const refreshToken = String(req.body.refresh_token || "");
    if (!refreshToken)
      return res.status(400).json({ error: "Refresh token is required" });
    const tokenHash = hashRefreshToken(refreshToken);
    const [rows] = await db().execute(
      "SELECT * FROM mobile_sessions WHERE refresh_token_hash = ? AND revoked_at IS NULL AND expires_at > NOW() LIMIT 1",
      [tokenHash],
    );
    const session = rows[0];
    if (!session)
      return res
        .status(401)
        .json({ error: "Refresh token is invalid or expired" });
    const user = await userWithProfile(session.user_id);
    if (!user)
      return res.status(401).json({ error: "User account no longer exists" });
    const nextRefreshToken = newRefreshToken();
    await db()
      .getConnection()
      .then(async (connection) => {
        try {
          await connection.beginTransaction();
          await connection.execute(
            "UPDATE mobile_sessions SET revoked_at = NOW(), last_used_at = NOW() WHERE id = ?",
            [session.id],
          );
          await connection.execute(
            "INSERT INTO mobile_sessions (id, user_id, device_id, refresh_token_hash, expires_at, last_used_at) VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY), NOW())",
            [
              newId(),
              session.user_id,
              session.device_id,
              hashRefreshToken(nextRefreshToken),
            ],
          );
          await connection.commit();
        } catch (error) {
          await connection.rollback();
          throw error;
        } finally {
          connection.release();
        }
      });
    res.json({
      data: {
        user,
        access_token: issueMobileAccessToken(user),
        refresh_token: nextRefreshToken,
      },
      error: null,
    });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message });
  }
});

app.post("/api/mobile/auth/revoke", requireAuth, async (req, res) => {
  try {
    if (req.body.refresh_token)
      await db().execute(
        "UPDATE mobile_sessions SET revoked_at = NOW() WHERE user_id = ? AND refresh_token_hash = ?",
        [req.user.id, hashRefreshToken(req.body.refresh_token)],
      );
    else
      await db().execute(
        "UPDATE mobile_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL",
        [req.user.id],
      );
    res.json({ data: { revoked: true }, error: null });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get("/api/mobile/sessions", requireAuth, async (req, res) => {
  try {
    const [rows] = await db().execute(
      "SELECT ms.id, ms.device_id, md.device_name, md.platform, md.last_seen_at, ms.expires_at, ms.last_used_at, ms.created_at FROM mobile_sessions ms LEFT JOIN mobile_devices md ON md.id = ms.device_id WHERE ms.user_id = ? AND ms.revoked_at IS NULL ORDER BY ms.last_used_at DESC",
      [req.user.id],
    );
    res.json({ data: rows, error: null });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.delete("/api/mobile/sessions/:sessionId", requireAuth, async (req, res) => {
  try {
    await db().execute(
      "UPDATE mobile_sessions SET revoked_at = NOW() WHERE id = ? AND user_id = ?",
      [req.params.sessionId, req.user.id],
    );
    res.json({ data: { revoked: true }, error: null });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

function registrationNeedsOfficialEmail(metadata = {}) {
  const products = Array.isArray(metadata.products) ? metadata.products : [];
  return Boolean(
    (metadata.account_type === "organisation" || products.includes("use_church_management")) &&
      metadata.official_email,
  );
}

async function registrationStateForUser(userId, suppliedUser = null) {
  const [accountRows] = await db().execute(
    "SELECT id, email, phone, country, region, city, address, email_confirmed_at, account_status FROM users WHERE id = ? LIMIT 1",
    [userId],
  );
  const account = accountRows[0] || null;
  if (!account) return null;
  const [profileRows] = await db().execute(
    "SELECT id, org_id, church_id, role, full_name, last_workspace_id FROM profiles WHERE id = ? LIMIT 1",
    [userId],
  );
  const profile = profileRows[0] || {};
  const [purposes] = await db().execute(
    `SELECT purpose, status, workspace_type, workspace_id, metadata_json, started_at, completed_at, updated_at
       FROM onboarding_purposes WHERE user_id = ? ORDER BY created_at ASC`,
    [userId],
  );
  const registrationPurpose = purposes.find((item) => item.purpose === "registration_profile") || null;
  let registrationMetadata = {};
  if (registrationPurpose?.metadata_json) {
    try {
      registrationMetadata = typeof registrationPurpose.metadata_json === "string"
        ? JSON.parse(registrationPurpose.metadata_json)
        : registrationPurpose.metadata_json;
    } catch {
      registrationMetadata = {};
    }
  }
  const [products] = await db().execute(
    `SELECT product_code, status, source, starts_at, ends_at, created_at, updated_at
       FROM user_product_entitlements WHERE user_id = ? ORDER BY created_at ASC`,
    [userId],
  );
  const [personalWorkspaces] = await db().execute(
    `SELECT id, name, workspace_type, status, created_at FROM personal_workspaces
      WHERE user_id = ? ORDER BY created_at ASC`,
    [userId],
  );
  const activeProducts = products.filter((item) => item.status === "active");
  const productCodes = new Set(activeProducts.map((item) => item.product_code));
  const purpose = (code) => purposes.find((item) => item.purpose === code) || null;
  const voiceWorkspace = personalWorkspaces.find(
    (item) => item.workspace_type === "personal_voice" && item.status === "active",
  ) || null;
  const profileComplete = Boolean(
    profile.full_name && account.email && account.phone && account.country && account.city,
  );
  const organisationConfigured = Boolean(profile.org_id) || purpose("register_organisation")?.status === "completed";
  const churchConfigured = Boolean(profile.church_id) || purpose("register_church")?.status === "completed";
  const verified = Boolean(account.email_confirmed_at);
  const officialEmailRequired = Boolean(
    (registrationMetadata.account_type === "organisation" || registrationMetadata.products?.includes?.("use_church_management")) &&
      registrationMetadata.official_email &&
      String(registrationMetadata.official_email).toLowerCase() !==
        String(account.email).toLowerCase(),
  );
  const officialEmailVerified = !officialEmailRequired || Boolean(registrationMetadata.official_email_verified_at);
  const organisationVoiceConfigured = organisationConfigured && purpose("use_voice")?.status === "completed";
  const voiceWorkspaceExists = Boolean(voiceWorkspace) || organisationVoiceConfigured;
  const voiceSelected = productCodes.has("voice") || voiceWorkspaceExists;
  // Existing church/organisation users predate product entitlements. Their
  // authorised tenant relationship is authoritative evidence that Church
  // Management was selected, even if the entitlement backfill has not run yet.
  const hasRegistrationProducts = Array.isArray(registrationMetadata.products);
  const churchManagementSelected = hasRegistrationProducts
    ? registrationMetadata.products.includes("use_church_management")
    : productCodes.has("church_management") || organisationConfigured || churchConfigured;
  const recoveredProducts = [
    ...activeProducts,
    ...(productCodes.has("voice") || !voiceWorkspaceExists
      ? []
      : [{ product_code: "voice", status: "active", source: "legacy_workspace" }]),
    ...(churchManagementSelected && !productCodes.has("church_management")
      ? [{ product_code: "church_management", status: "active", source: "legacy_tenant" }]
      : []),
  ];
  const registrationCompleted = verified && officialEmailVerified &&
    (!voiceSelected || voiceWorkspaceExists) &&
    (!churchManagementSelected || (organisationConfigured || churchConfigured));

  let authorisedWorkspaces = [];
  if (verified && suppliedUser) {
    const workspaceResult = await adminWorkspacesFor({ ...suppliedUser, ...profile, id: userId });
    authorisedWorkspaces = workspaceResult.workspaces || [];
  }
  const lastValidWorkspace =
    authorisedWorkspaces.find((item) => item.id === profile.last_workspace_id) ||
    authorisedWorkspaces.find((item) => item.id === defaultWorkspaceId({ ...suppliedUser, ...profile }, authorisedWorkspaces)) ||
    null;

  let nextStep = "completed";
  if (!verified) nextStep = "verify_email";
  else if (!officialEmailVerified) nextStep = "verify_official_email";
  else if (!activeProducts.length) nextStep = "choose_products";
  else if (churchManagementSelected && !organisationConfigured && !churchConfigured) nextStep = "ministry_setup";
  else if (voiceSelected && !voiceWorkspaceExists) nextStep = "voice_workspace";

  return {
    account: {
      id: account.id,
      email: account.email,
      status: account.account_status,
      verified,
      email_confirmed_at: account.email_confirmed_at,
    },
    profile: {
      id: userId,
      full_name: profile.full_name || null,
      completion_status: profileComplete ? "complete" : "incomplete",
      org_id: profile.org_id || null,
      church_id: profile.church_id || null,
      role: profile.role || null,
    },
    registration: {
      status: registrationPurpose?.status || "not_started",
      metadata: registrationMetadata,
      updated_at: registrationPurpose?.updated_at || null,
      official_email: registrationMetadata.official_email || null,
      official_email_required: Boolean(officialEmailRequired),
      official_email_verified: officialEmailVerified,
    },
    purposes,
    products: recoveredProducts,
    workspaces: personalWorkspaces,
    authorised_workspaces: authorisedWorkspaces,
    last_valid_workspace: lastValidWorkspace,
    configuration: {
      church: { status: churchConfigured ? "complete" : "incomplete", church_id: profile.church_id || null },
      organisation: { status: organisationConfigured && officialEmailVerified ? "complete" : "incomplete", organisation_id: profile.org_id || null, official_email_verified: officialEmailVerified },
    },
    selected_products: {
      voice: voiceSelected,
      church_management: churchManagementSelected,
    },
    registration_completed: registrationCompleted,
    next_step: nextStep,
  };
}

app.get("/api/onboarding", requireAuth, async (req, res) => {
  try {
    const recovery = await registrationStateForUser(req.user.id, req.user);
    res.json({ data: recovery, error: null });
  } catch (error) {
    res
      .status(500)
      .json({ error: error.message, code: "ONBOARDING_LOAD_FAILED" });
  }
});

app.put("/api/onboarding/purposes", requireAuth, async (req, res) => {
  let connection;
  try {
    const selected = [
      ...new Set(
        Array.isArray(req.body?.purposes)
          ? req.body.purposes.map((value) => String(value).trim())
          : [],
      ),
    ];
    if (!selected.length)
      return res
        .status(400)
        .json({
          error: "Select at least one way to use Shema",
          code: "ONBOARDING_SELECTION_REQUIRED",
        });
    if (selected.some((purpose) => !ONBOARDING_PURPOSES.has(purpose)))
      return res
        .status(400)
        .json({
          error: "One or more onboarding options are not available",
          code: "INVALID_ONBOARDING_PURPOSE",
        });
    connection = await db().getConnection();
    await connection.beginTransaction();
    const productMap = {
      use_voice: "voice",
      use_church_management: "church_management",
    };
    for (const purpose of selected) {
      await connection.execute(
        `INSERT INTO onboarding_purposes (id, user_id, purpose, status, started_at)
         VALUES (?, ?, ?, 'not_started', NOW())
         ON DUPLICATE KEY UPDATE updated_at = NOW()`,
        [newId(), req.user.id, purpose],
      );
      if (productMap[purpose]) {
        await connection.execute(
          `INSERT INTO user_product_entitlements (id, user_id, product_code, status, source, starts_at)
           VALUES (?, ?, ?, 'active', 'registration', NOW())
           ON DUPLICATE KEY UPDATE status = 'active', ends_at = NULL, updated_at = NOW()`,
          [newId(), req.user.id, productMap[purpose]],
        );
      }
    }
    await connection.commit();
    const recovery = await registrationStateForUser(req.user.id, req.user);
    res.json({ data: recovery, error: null });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    res
      .status(500)
      .json({ error: error.message, code: "ONBOARDING_SAVE_FAILED" });
  } finally {
    connection?.release();
  }
});

app.post("/api/onboarding/voice/complete", requireAuth, async (req, res) => {
  let connection;
  try {
    connection = await db().getConnection();
    await connection.beginTransaction();
    const [existing] = await connection.execute(
      `SELECT id, name, workspace_type, status FROM personal_workspaces
        WHERE user_id = ? AND workspace_type = 'personal_voice' LIMIT 1`,
      [req.user.id],
    );
    const requestedName = String(req.body?.name || "").trim();
    const workspace = existing[0] || {
      id: newId(),
      name: requestedName || "My Shema Voice",
      workspace_type: "personal_voice",
      status: "active",
    };
    if (!existing[0])
      await connection.execute(
        "INSERT INTO personal_workspaces (id, user_id, name, workspace_type, status) VALUES (?, ?, ?, ?, ?)",
        [
          workspace.id,
          req.user.id,
          workspace.name,
          workspace.workspace_type,
          workspace.status,
        ],
      );
    await connection.execute(
      `INSERT INTO onboarding_purposes (id, user_id, purpose, status, workspace_type, workspace_id, started_at, completed_at)
       VALUES (?, ?, 'use_voice', 'completed', 'personal_voice', ?, NOW(), NOW())
       ON DUPLICATE KEY UPDATE status = 'completed', workspace_type = 'personal_voice', workspace_id = VALUES(workspace_id), completed_at = NOW(), updated_at = NOW()`,
      [newId(), req.user.id, workspace.id],
    );
    await connection.execute(
      `INSERT INTO user_product_entitlements (id, user_id, product_code, status, source, starts_at)
       VALUES (?, ?, 'voice', 'active', 'voice_workspace', NOW())
       ON DUPLICATE KEY UPDATE status = 'active', ends_at = NULL, updated_at = NOW()`,
      [newId(), req.user.id],
    );
    await connection.commit();
    res.json({ data: { workspace }, error: null });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    res
      .status(500)
      .json({ error: error.message, code: "VOICE_WORKSPACE_SETUP_FAILED" });
  } finally {
    connection?.release();
  }
});

app.post("/api/onboarding/tenant", requireAuth, async (req, res) => {
  let connection;
  try {
    const organisationName = String(req.body?.organisation_name || "").trim();
    const churchName = String(req.body?.church_name || "").trim();
    const organisationType = String(req.body?.organisation_type || "church").trim().toLowerCase();
    const allowedOrganisationTypes = new Set(["denomination", "church_network", "ministry_organisation", "christian_fellowship", "missionary_organisation", "other", "church"]);
    const officialEmail = String(req.body?.official_email || "").trim().toLowerCase() || null;
    const officialPhone = String(req.body?.official_phone || "").trim() || null;
    const countryCode = String(req.body?.country_code || "").trim().toUpperCase();
    const country = String(req.body?.country || "").trim() || null;
    const region = String(req.body?.region || "").trim() || null;
    const city = String(req.body?.city || "").trim() || null;
    const address = String(req.body?.address || "").trim() || null;
    const postalCode = String(req.body?.postal_code || "").trim() || null;
    const websiteUrl = String(req.body?.website_url || "").trim() || null;
    const timezone = String(req.body?.timezone || "").trim() || "UTC";
    const mainBranchName = String(req.body?.main_branch_name || "").trim() || "Main Branch";
    const currency = billingCurrency(req.body?.billing_currency);
    const activateVoice = req.body?.activate_voice === true;
    const activateChurchManagement = req.body?.activate_church_management === true;
    if (!allowedOrganisationTypes.has(organisationType))
      return res.status(400).json({ error: "Select a valid organisation type", code: "TENANT_TYPE_INVALID" });
    if (!organisationName && !churchName)
      return res
        .status(400)
        .json({
          error: "Enter an organisation or church name",
          code: "TENANT_NAME_REQUIRED",
        });
    if (!country || !countryCode || !/^[A-Z]{2}$/.test(countryCode))
      return res.status(400).json({ error: "Select a valid country", code: "TENANT_COUNTRY_REQUIRED" });
    if (!city)
      return res.status(400).json({ error: "Enter the headquarters city or town", code: "TENANT_CITY_REQUIRED" });
    try { new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(); }
    catch { return res.status(400).json({ error: "Select a valid time zone", code: "TENANT_TIMEZONE_INVALID" }); }
    if (officialEmail && !/^\S+@\S+\.\S+$/.test(officialEmail))
      return res.status(400).json({ error: "Enter a valid official email address", code: "TENANT_EMAIL_INVALID" });

    const [registrationRows] = await db().execute(
      "SELECT metadata_json FROM onboarding_purposes WHERE user_id = ? AND purpose = 'registration_profile' LIMIT 1",
      [req.user.id],
    );
    let registrationMetadata = {};
    try {
      registrationMetadata = registrationRows[0]?.metadata_json
        ? (typeof registrationRows[0].metadata_json === "string" ? JSON.parse(registrationRows[0].metadata_json) : registrationRows[0].metadata_json)
        : {};
    } catch { registrationMetadata = {}; }
    const organisationOfficialRequired = Boolean(
      (registrationMetadata.account_type === "organisation" || registrationMetadata.products?.includes?.("use_church_management")) &&
        registrationMetadata.official_email &&
        String(registrationMetadata.official_email).toLowerCase() !==
          String(req.user.email).toLowerCase(),
    );
    if (organisationOfficialRequired && !registrationMetadata.official_email_verified_at)
      return res.status(403).json({ error: "Verify the organisation's official email before provisioning this workspace", code: "OFFICIAL_EMAIL_VERIFICATION_REQUIRED" });

    const [profileRows] = await db().execute(
      "SELECT org_id, church_id, role FROM profiles WHERE id = ? LIMIT 1",
      [req.user.id],
    );
    const profile = profileRows[0] || {};
    connection = await db().getConnection();
    await connection.beginTransaction();

    let organisationId = profile.org_id;
    let organisation;
    if (organisationId) {
      const [rows] = await connection.execute(
        "SELECT id, name, slug FROM organizations WHERE id = ? LIMIT 1",
        [organisationId],
      );
      organisation = rows[0];
    } else {
      organisationId = newId();
      const name = organisationName || churchName;
      const slug = await uniqueSlug("organizations", name);
      await connection.execute(
        `INSERT INTO organizations (id, name, slug, organization_type, country_code, country, region, city, address, postal_code, website_url, timezone, contact_email, phone, billing_currency, platform_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
        [
          organisationId,
          name,
          slug,
          churchName ? "church" : organisationType,
          countryCode,
          country,
          region,
          city,
          address,
          postalCode,
          websiteUrl,
          timezone,
          officialEmail,
          officialPhone,
          currency,
        ],
      );
      organisation = { id: organisationId, name, slug };
    }

    let church = null;
    if (churchName) {
      if (profile.church_id) {
        const [rows] = await connection.execute(
          "SELECT id, name, slug FROM churches WHERE id = ? LIMIT 1",
          [profile.church_id],
        );
        church = rows[0];
      } else {
        const churchId = newId();
        const churchSlug = await uniqueSlug("churches", churchName);
        const [existingChurchRows] = await connection.execute(
          "SELECT id, name, slug FROM churches WHERE org_id = ? AND LOWER(name) = LOWER(?) LIMIT 1",
          [organisationId, churchName],
        );
        if (existingChurchRows[0]) {
          church = existingChurchRows[0];
        } else {
          await connection.execute(
            `INSERT INTO churches (id, org_id, name, slug, contact_email, phone, country_code, country, region, city, address, postal_code, website_url, timezone, billing_currency, platform_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
            [churchId, organisationId, churchName, churchSlug, officialEmail, officialPhone, countryCode, country, region, city, address, postalCode, websiteUrl, timezone, currency],
          );
          await connection.execute("INSERT INTO live_sessions (id, church_id) VALUES (?, ?)", [newId(), churchId]);
          await connection.execute(
            `INSERT INTO church_branches (id, church_id, name, code, address, country_code, country, region, city, phone, postal_code, timezone, contact_email, discoverable, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`,
            [newId(), churchId, mainBranchName, normalizeDiscoveryCode(`${slugify(churchName).replaceAll("-", "").slice(0, 12) || "CHURCH"}-MAIN`), address, countryCode, country, region, city, officialPhone, postalCode, timezone, officialEmail],
          );
          church = { id: churchId, name: churchName, slug: churchSlug };
        }
      }
    }

    // Creating a church under an organisation must not downgrade the owner’s
    // permanent organisation role. The active church is selected separately
    // through the workspace context and does not replace profile scope.
    const preservesOrganisationRole = ["super_admin", "org_admin"].includes(profile.role);
    const nextRole = profile.role === "super_admin"
      ? "super_admin"
      : preservesOrganisationRole
        ? "org_admin"
        : church
          ? "church_admin"
          : "org_admin";
    const nextChurchId = ["super_admin", "org_admin"].includes(nextRole)
      ? null
      : church?.id || null;
    await connection.execute(
      "UPDATE profiles SET org_id = ?, church_id = ?, role = ? WHERE id = ?",
      [organisationId, nextChurchId, nextRole, req.user.id],
    );
    if (nextRole === "org_admin") {
      // The creator is the organisation owner through the existing scoped
      // access-assignment model. This is idempotent for resumed setup.
      await connection.execute(
        `INSERT INTO access_assignments
          (id, user_id, role_name, scope_type, org_id, church_id, branch_id, created_by)
         SELECT ?, ?, 'org_admin', 'organisation', ?, NULL, NULL, ?
         FROM DUAL
         WHERE NOT EXISTS (
           SELECT 1 FROM access_assignments
            WHERE user_id = ? AND role_name = 'org_admin' AND scope_type = 'organisation'
              AND org_id = ? AND status = 'active'
         )`,
        [newId(), req.user.id, organisationId, req.user.id, req.user.id, organisationId],
      );
    } else if (nextRole === "church_admin" && church?.id) {
      await connection.execute(
        `INSERT INTO access_assignments
          (id, user_id, role_name, scope_type, org_id, church_id, branch_id, created_by)
         SELECT ?, ?, 'church_admin', 'church', ?, ?, NULL, ?
         FROM DUAL
         WHERE NOT EXISTS (
           SELECT 1 FROM access_assignments
            WHERE user_id = ? AND role_name = 'church_admin' AND scope_type = 'church'
              AND church_id = ? AND status = 'active'
         )`,
        [newId(), req.user.id, organisationId, church.id, req.user.id, req.user.id, church.id],
      );
    }
    if (activateChurchManagement) {
      await connection.execute(
        `INSERT INTO user_product_entitlements (id, user_id, product_code, status, source, starts_at)
         VALUES (?, ?, 'church_management', 'active', 'tenant_setup', NOW())
         ON DUPLICATE KEY UPDATE status = 'active', ends_at = NULL, updated_at = NOW()`,
        [newId(), req.user.id],
      );
    }
    if (activateVoice) {
      await connection.execute(
        `INSERT INTO user_product_entitlements (id, user_id, product_code, status, source, starts_at)
         VALUES (?, ?, 'voice', 'active', 'organisation_setup', NOW())
         ON DUPLICATE KEY UPDATE status = 'active', ends_at = NULL, updated_at = NOW()`,
        [newId(), req.user.id],
      );
      await connection.execute(
        `UPDATE onboarding_purposes
            SET status = 'completed', workspace_type = 'organisation', workspace_id = ?, completed_at = NOW(), updated_at = NOW()
          WHERE user_id = ? AND purpose = 'use_voice'`,
        [organisationId, req.user.id],
      );
    }
    if (church) {
      await connection.execute(
        "UPDATE onboarding_purposes SET status = 'completed', workspace_type = 'church', workspace_id = ?, completed_at = NOW(), updated_at = NOW() WHERE user_id = ? AND purpose = 'register_church'",
        [church.id, req.user.id],
      );
    } else {
      await connection.execute(
        "UPDATE onboarding_purposes SET status = 'completed', workspace_type = 'organisation', workspace_id = ?, completed_at = NOW(), updated_at = NOW() WHERE user_id = ? AND purpose = 'register_organisation'",
        [organisationId, req.user.id],
      );
    }
    await connection.commit();
    res.status(201).json({
      data: {
        organisation,
        church,
        organisation_id: organisationId,
        church_id: church?.id || null,
        workspace_id: church ? `church:${church.id}` : `organisation:${organisationId}`,
      },
      error: null,
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    res
      .status(error.code === "ER_DUP_ENTRY" ? 409 : 500)
      .json({
        error: error.message,
        code: error.code || "TENANT_SETUP_FAILED",
      });
  } finally {
    connection?.release();
  }
});

app.get("/api/workspace/organisation-dashboard", requireAuth, async (req, res) => {
  try {
    const workspace = req.user.active_workspace;
    if (req.user.role === "church_member" || workspace?.type !== "organisation")
      return res.status(403).json({
        success: false,
        error: "An authorised organisation workspace is required",
        code: "ORGANISATION_WORKSPACE_REQUIRED",
      });
    const organisationId = workspace.organisation_id;
    const [organisationRows] = await db().execute(
      "SELECT id, name, slug, organization_type, description, country, region, city, address, postal_code, timezone, billing_currency, platform_status, created_at FROM organizations WHERE id = ? LIMIT 1",
      [organisationId],
    );
    const organisation = organisationRows[0];
    if (!organisation)
      return res.status(404).json({ success: false, error: "Organisation not found", code: "RESOURCE_NOT_FOUND" });

    const [churchCountRows] = await db().execute(
      "SELECT COUNT(*) AS total, SUM(platform_status = 'active') AS active FROM churches WHERE org_id = ?",
      [organisationId],
    );
    const [branchCountRows] = await db().execute(
      "SELECT COUNT(*) AS total, SUM(b.is_active = 1) AS active FROM church_branches b JOIN churches c ON c.id = b.church_id WHERE c.org_id = ?",
      [organisationId],
    );
    const [memberCountRows] = await db().execute(
      "SELECT COUNT(*) AS total, SUM(m.status = 'active') AS active FROM church_members m JOIN churches c ON c.id = m.church_id WHERE c.org_id = ?",
      [organisationId],
    );
    const [administratorRows] = await db().execute(
      "SELECT COUNT(*) AS total FROM profiles WHERE org_id = ? AND role IN ('org_admin', 'church_admin', 'branch_admin', 'operator')",
      [organisationId],
    );
    const [attendanceRows] = await db().execute(
      "SELECT COUNT(*) AS total FROM attendance_entries ae JOIN attendance_sessions ats ON ats.id = ae.session_id JOIN churches c ON c.id = ats.church_id WHERE c.org_id = ? AND ats.session_date >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)",
      [organisationId],
    );
    const [eventRows] = await db().execute(
      "SELECT COUNT(*) AS total FROM church_events e JOIN churches c ON c.id = e.church_id WHERE c.org_id = ? AND e.starts_at >= NOW() AND e.status IN ('scheduled', 'published')",
      [organisationId],
    );
    const [financeRows] = await db().execute(
      "SELECT ft.currency, COALESCE(SUM(CASE WHEN ft.transaction_type IN ('income', 'giving', 'donation') THEN ft.amount_minor ELSE 0 END), 0) AS income_minor, COALESCE(SUM(CASE WHEN ft.transaction_type NOT IN ('income', 'giving', 'donation') THEN ft.amount_minor ELSE 0 END), 0) AS expense_minor FROM finance_transactions ft JOIN churches c ON c.id = ft.church_id WHERE c.org_id = ? GROUP BY ft.currency ORDER BY ft.currency ASC",
      [organisationId],
    );
    const [churchRows] = await db().execute(
      `SELECT c.id, c.name, c.slug, c.country, c.region, c.city, c.platform_status, c.created_at,
              COUNT(DISTINCT b.id) AS branch_count, COUNT(DISTINCT m.id) AS member_count
         FROM churches c
         LEFT JOIN church_branches b ON b.church_id = c.id
         LEFT JOIN church_members m ON m.church_id = c.id
        WHERE c.org_id = ?
        GROUP BY c.id, c.name, c.slug, c.country, c.region, c.city, c.platform_status, c.created_at
        ORDER BY c.name ASC`,
      [organisationId],
    );
    const [recentActivity] = await db().execute(
      `SELECT al.id, al.action, al.entity_type, al.created_at,
              COALESCE(p.full_name, u.email, 'System') AS actor_name,
              c.name AS church_name
         FROM activity_logs al
         LEFT JOIN users u ON u.id = al.actor_id
         LEFT JOIN profiles p ON p.id = al.actor_id
         LEFT JOIN churches c ON c.id = al.church_id
        WHERE c.org_id = ?
        ORDER BY al.created_at DESC LIMIT 8`,
      [organisationId],
    );
    const totalChurches = Number(churchCountRows[0]?.total || 0);
    res.json({
      success: true,
      data: {
        context: { workspace, organisation },
        metrics: {
          total_churches: totalChurches,
          active_churches: Number(churchCountRows[0]?.active || 0),
          total_branches: Number(branchCountRows[0]?.total || 0),
          active_branches: Number(branchCountRows[0]?.active || 0),
          total_members: Number(memberCountRows[0]?.total || 0),
          active_members: Number(memberCountRows[0]?.active || 0),
          administrators: Number(administratorRows[0]?.total || 0),
          attendance_30d: Number(attendanceRows[0]?.total || 0),
          upcoming_events: Number(eventRows[0]?.total || 0),
        },
        churches: churchRows,
        finance_by_currency: financeRows,
        recent_activity: recentActivity,
        checklist: {
          register_first_church: totalChurches === 0,
          configure_first_church: totalChurches > 0 && churchRows.some((church) => !church.city),
          invite_staff: Number(administratorRows[0]?.total || 0) < 2,
        },
      },
      error: null,
    });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, error: error.message, code: error.code || "ORGANISATION_DASHBOARD_FAILED" });
  }
});

app.get("/api/workspace/organisation-dashboard-analytics", requireAuth, async (req, res) => {
  try {
    const workspace = req.user.active_workspace;
    if (req.user.role === "church_member" || workspace?.type !== "organisation")
      return res.status(403).json({ success: false, error: "An authorised organisation workspace is required", code: "ORGANISATION_WORKSPACE_REQUIRED" });

    const organisationId = workspace.organisation_id;
    const requestedPeriod = String(req.query.period || "this_month").toLowerCase();
    const period = dashboardPeriod(req.query);
    const churchId = String(req.query.church_id || "").trim() || null;
    const branchId = String(req.query.branch_id || "").trim() || null;
    const [organisationRows] = await db().execute(
      "SELECT id, name, slug, logo_url, organization_type, description, country, region, city, address, timezone, billing_currency, platform_status, created_at FROM organizations WHERE id = ? LIMIT 1",
      [organisationId],
    );
    const organisation = organisationRows[0];
    if (!organisation) return res.status(404).json({ success: false, error: "Organisation not found", code: "RESOURCE_NOT_FOUND" });

    const [scopeChurches] = await db().execute(
      "SELECT id, name, country, region, city, platform_status, created_at FROM churches WHERE org_id = ? ORDER BY name ASC",
      [organisationId],
    );
    const [scopeBranches] = await db().execute(
      `SELECT b.id, b.church_id, b.name, b.city, b.region, b.is_active, b.created_at, c.name AS church_name
         FROM church_branches b JOIN churches c ON c.id = b.church_id
        WHERE c.org_id = ? ORDER BY c.name ASC, b.name ASC`,
      [organisationId],
    );
    const selectedChurch = churchId && scopeChurches.find(item => item.id === churchId);
    const selectedBranch = branchId && scopeBranches.find(item => item.id === branchId);
    if (churchId && !selectedChurch) return res.status(400).json({ success: false, error: "The selected church is outside this organisation", code: "INVALID_CHURCH_SCOPE" });
    if (branchId && (!selectedBranch || (churchId && selectedBranch.church_id !== churchId))) return res.status(400).json({ success: false, error: "The selected branch is outside this organisation", code: "INVALID_BRANCH_SCOPE" });

    const scope = (churchAlias = "c", branchExpression = null) => {
      const conditions = [`${churchAlias}.org_id = ?`];
      const params = [organisationId];
      if (churchId) { conditions.push(`${churchAlias}.id = ?`); params.push(churchId); }
      if (branchId) {
        if (branchExpression) { conditions.push(`${branchExpression} = ?`); params.push(branchId); }
        else { conditions.push(`${churchAlias}.id = (SELECT church_id FROM church_branches WHERE id = ?)`); params.push(branchId); }
      }
      return { sql: conditions.join(" AND "), params };
    };
    const periodCondition = (field, range = period) => ({ sql: `${field} >= ? AND ${field} <= ?`, params: [range.from, range.to] });
    const previousCondition = field => ({ sql: `${field} >= ? AND ${field} <= ?`, params: [period.previous_from, period.previous_to] });
    const bucketExpression = field => period.granularity === "hour"
      ? `DATE_FORMAT(${field}, '%Y-%m-%d %H:00')`
      : period.granularity === "week"
        ? `DATE_FORMAT(DATE_SUB(DATE(${field}), INTERVAL WEEKDAY(DATE(${field})) DAY), '%Y-%m-%d')`
        : period.granularity === "month"
          ? `DATE_FORMAT(${field}, '%Y-%m-01')`
          : `DATE(${field})`;
    const number = value => Number(value || 0);
    const percentChange = (current, previous) => previous ? Number((((current - previous) / previous) * 100).toFixed(1)) : current ? 100 : 0;

    const churchScope = scope("c");
    const branchScope = scope("c", branchId ? "b.id" : null);
    const memberScope = scope("c", branchId ? "m.branch_id" : null);
    const attendanceScope = scope("c", branchId ? "ats.branch_id" : null);
    const eventScope = scope("c", branchId ? "e.branch_id" : null);
    const financeScope = scope("c", branchId ? "ft.branch_id" : null);
    const requestScope = scope("c", branchId ? "mr.branch_id" : null);

    const [churchCountRows] = await db().execute(`SELECT COUNT(*) AS total, SUM(c.platform_status = 'active') AS active FROM churches c WHERE ${churchScope.sql}`, churchScope.params);
    const [branchCountRows] = await db().execute(`SELECT COUNT(DISTINCT b.id) AS total, SUM(b.is_active = 1) AS active FROM church_branches b JOIN churches c ON c.id = b.church_id WHERE ${branchScope.sql}`, branchScope.params);
    const [memberCountRows] = await db().execute(`SELECT COUNT(*) AS total, SUM(m.status = 'active') AS active FROM church_members m JOIN churches c ON c.id = m.church_id WHERE ${memberScope.sql}`, memberScope.params);
    const [administratorRows] = await db().execute("SELECT COUNT(*) AS total FROM profiles p WHERE p.org_id = ? AND p.role IN ('org_admin', 'church_admin', 'branch_admin', 'operator')", [organisationId]);
    const currentMemberPeriod = periodCondition("COALESCE(m.join_date, DATE(m.created_at))");
    const previousMemberPeriod = previousCondition("COALESCE(m.join_date, DATE(m.created_at))");
    const [newMemberRows] = await db().execute(`SELECT COUNT(*) AS total FROM church_members m JOIN churches c ON c.id = m.church_id WHERE ${memberScope.sql} AND ${currentMemberPeriod.sql}`, [...memberScope.params, ...currentMemberPeriod.params]);
    const [previousMemberRows] = await db().execute(`SELECT COUNT(*) AS total FROM church_members m JOIN churches c ON c.id = m.church_id WHERE ${memberScope.sql} AND ${previousMemberPeriod.sql}`, [...memberScope.params, ...previousMemberPeriod.params]);
    const currentAttendancePeriod = periodCondition("ats.session_date");
    const previousAttendancePeriod = previousCondition("ats.session_date");
    const [attendanceRows] = await db().execute(`SELECT COUNT(*) AS entries, COUNT(DISTINCT CASE WHEN ae.member_id IS NOT NULL THEN ae.member_id ELSE CONCAT('visitor:', ae.id) END) AS unique_attendees, SUM(ae.member_id IS NULL) AS visitors FROM attendance_entries ae JOIN attendance_sessions ats ON ats.id = ae.session_id JOIN churches c ON c.id = ats.church_id WHERE ${attendanceScope.sql} AND ${currentAttendancePeriod.sql}`, [...attendanceScope.params, ...currentAttendancePeriod.params]);
    const [previousAttendanceRows] = await db().execute(`SELECT COUNT(*) AS entries, SUM(ae.member_id IS NULL) AS visitors FROM attendance_entries ae JOIN attendance_sessions ats ON ats.id = ae.session_id JOIN churches c ON c.id = ats.church_id WHERE ${attendanceScope.sql} AND ${previousAttendancePeriod.sql}`, [...attendanceScope.params, ...previousAttendancePeriod.params]);
    const [eventRows] = await db().execute(`SELECT COUNT(*) AS total FROM church_events e JOIN churches c ON c.id = e.church_id WHERE ${eventScope.sql} AND e.starts_at >= NOW() AND e.status IN ('scheduled', 'published')`, eventScope.params);
    const requestPeriod = periodCondition("mr.created_at");
    const [pendingRows] = await db().execute(`SELECT COUNT(*) AS total FROM member_requests mr JOIN churches c ON c.id = mr.church_id WHERE ${requestScope.sql} AND mr.status IN ('new', 'in_review') AND ${requestPeriod.sql}`, [...requestScope.params, ...requestPeriod.params]);

    const memberBucket = bucketExpression("COALESCE(m.join_date, m.created_at)");
    const [membershipTrend] = await db().execute(`SELECT ${memberBucket} AS bucket, COUNT(*) AS new_members, SUM(m.status = 'active') AS active_members FROM church_members m JOIN churches c ON c.id = m.church_id WHERE ${memberScope.sql} AND ${currentMemberPeriod.sql} GROUP BY bucket ORDER BY bucket ASC`, [...memberScope.params, ...currentMemberPeriod.params]);
    const attendanceBucket = bucketExpression("ats.session_date");
    const [attendanceTrend] = await db().execute(`SELECT ${attendanceBucket} AS bucket, COUNT(*) AS attendance, COUNT(DISTINCT CASE WHEN ae.member_id IS NOT NULL THEN ae.member_id ELSE CONCAT('visitor:', ae.id) END) AS unique_attendees, SUM(ae.member_id IS NULL) AS visitors FROM attendance_entries ae JOIN attendance_sessions ats ON ats.id = ae.session_id JOIN churches c ON c.id = ats.church_id WHERE ${attendanceScope.sql} AND ${currentAttendancePeriod.sql} GROUP BY bucket ORDER BY bucket ASC`, [...attendanceScope.params, ...currentAttendancePeriod.params]);
    const churchBucket = bucketExpression("c.created_at");
    const [churchTrend] = await db().execute(`SELECT ${churchBucket} AS bucket, COUNT(*) AS churches FROM churches c WHERE ${churchScope.sql} AND c.created_at >= ? AND c.created_at <= ? GROUP BY bucket ORDER BY bucket ASC`, [...churchScope.params, period.from, period.to]);
    const branchBucket = bucketExpression("b.created_at");
    const [branchTrend] = await db().execute(`SELECT ${branchBucket} AS bucket, COUNT(*) AS branches FROM church_branches b JOIN churches c ON c.id = b.church_id WHERE ${branchScope.sql} AND b.created_at >= ? AND b.created_at <= ? GROUP BY bucket ORDER BY bucket ASC`, [...branchScope.params, period.from, period.to]);

    const [churchRows] = await db().execute(`SELECT c.id, c.name, c.country, c.region, c.city, c.platform_status, c.created_at, COUNT(DISTINCT b.id) AS branch_count, COUNT(DISTINCT m.id) AS member_count, COUNT(DISTINCT CASE WHEN m.status = 'active' THEN m.id END) AS active_member_count FROM churches c LEFT JOIN church_branches b ON b.church_id = c.id LEFT JOIN church_members m ON m.church_id = c.id WHERE ${churchScope.sql} GROUP BY c.id, c.name, c.country, c.region, c.city, c.platform_status, c.created_at ORDER BY c.name ASC`, churchScope.params);
    const [newByChurch] = await db().execute(`SELECT c.id, COUNT(*) AS new_members FROM church_members m JOIN churches c ON c.id = m.church_id WHERE ${memberScope.sql} AND ${currentMemberPeriod.sql} GROUP BY c.id`, [...memberScope.params, ...currentMemberPeriod.params]);
    const [attendanceByChurch] = await db().execute(`SELECT c.id, COUNT(*) AS attendance FROM attendance_entries ae JOIN attendance_sessions ats ON ats.id = ae.session_id JOIN churches c ON c.id = ats.church_id WHERE ${attendanceScope.sql} AND ${currentAttendancePeriod.sql} GROUP BY c.id`, [...attendanceScope.params, ...currentAttendancePeriod.params]);
    const [countryRows] = await db().execute(`SELECT COALESCE(c.country, 'Unknown') AS label, COUNT(*) AS churches, COALESCE(SUM(member_counts.members), 0) AS members FROM churches c LEFT JOIN (SELECT church_id, COUNT(*) AS members FROM church_members GROUP BY church_id) member_counts ON member_counts.church_id = c.id WHERE ${churchScope.sql} GROUP BY COALESCE(c.country, 'Unknown') ORDER BY churches DESC, label ASC`, churchScope.params);

    const financeAllowed = await hasPermission(req.user, "finance.view");
    let financeRows = [];
    let financeTrend = [];
    let financeByChurch = [];
    if (financeAllowed) {
      const financePeriod = periodCondition("ft.transaction_date");
      const financeBucket = bucketExpression("ft.transaction_date");
      [financeRows] = await db().execute(`SELECT ft.currency, COALESCE(SUM(CASE WHEN ft.transaction_type IN ('income', 'giving', 'donation') THEN ft.amount_minor ELSE 0 END), 0) AS income_minor, COALESCE(SUM(CASE WHEN ft.transaction_type NOT IN ('income', 'giving', 'donation') THEN ft.amount_minor ELSE 0 END), 0) AS expense_minor FROM finance_transactions ft JOIN churches c ON c.id = ft.church_id WHERE ${financeScope.sql} AND ${financePeriod.sql} AND ft.status NOT IN ('void', 'cancelled') GROUP BY ft.currency ORDER BY ft.currency ASC`, [...financeScope.params, ...financePeriod.params]);
      [financeTrend] = await db().execute(`SELECT ${financeBucket} AS bucket, ft.currency, COALESCE(SUM(CASE WHEN ft.transaction_type IN ('income', 'giving', 'donation') THEN ft.amount_minor ELSE 0 END), 0) AS income_minor, COALESCE(SUM(CASE WHEN ft.transaction_type NOT IN ('income', 'giving', 'donation') THEN ft.amount_minor ELSE 0 END), 0) AS expense_minor FROM finance_transactions ft JOIN churches c ON c.id = ft.church_id WHERE ${financeScope.sql} AND ${financePeriod.sql} AND ft.status NOT IN ('void', 'cancelled') GROUP BY bucket, ft.currency ORDER BY bucket ASC`, [...financeScope.params, ...financePeriod.params]);
      [financeByChurch] = await db().execute(`SELECT c.id AS church_id, ft.currency, COALESCE(SUM(CASE WHEN ft.transaction_type IN ('income', 'giving', 'donation') THEN ft.amount_minor ELSE 0 END), 0) AS income_minor, COALESCE(SUM(CASE WHEN ft.transaction_type NOT IN ('income', 'giving', 'donation') THEN ft.amount_minor ELSE 0 END), 0) AS expense_minor FROM finance_transactions ft JOIN churches c ON c.id = ft.church_id WHERE ${financeScope.sql} AND ${financePeriod.sql} AND ft.status NOT IN ('void', 'cancelled') GROUP BY c.id, ft.currency ORDER BY c.name ASC`, [...financeScope.params, ...financePeriod.params]);
    }

    const [upcomingEvents] = await db().execute(`SELECT e.id, e.title, e.starts_at, e.event_type, e.status, c.id AS church_id, c.name AS church_name, b.name AS branch_name FROM church_events e JOIN churches c ON c.id = e.church_id LEFT JOIN church_branches b ON b.id = e.branch_id WHERE ${eventScope.sql} AND e.starts_at >= NOW() AND e.status IN ('scheduled', 'published') ORDER BY e.starts_at ASC LIMIT 5`, eventScope.params);
    const [pendingRequests] = await db().execute(`SELECT mr.id, mr.subject, mr.priority, mr.status, mr.created_at, c.name AS church_name FROM member_requests mr JOIN churches c ON c.id = mr.church_id WHERE ${requestScope.sql} AND mr.status IN ('new', 'in_review') ORDER BY mr.created_at DESC LIMIT 5`, requestScope.params);
    const [recentMembers] = await db().execute(`SELECT m.id, CONCAT(m.first_name, ' ', m.last_name) AS name, m.created_at, c.name AS church_name FROM church_members m JOIN churches c ON c.id = m.church_id WHERE ${memberScope.sql} ORDER BY m.created_at DESC LIMIT 5`, memberScope.params);
    const [recentChurches] = await db().execute(`SELECT c.id, c.name, c.city, c.country, c.created_at FROM churches c WHERE ${churchScope.sql} ORDER BY c.created_at DESC LIMIT 5`, churchScope.params);
    const [recentBranches] = await db().execute(`SELECT b.id, b.name, b.city, b.created_at, c.name AS church_name FROM church_branches b JOIN churches c ON c.id = b.church_id WHERE ${branchScope.sql} ORDER BY b.created_at DESC LIMIT 5`, branchScope.params);
    const [recentActivity] = await db().execute(`SELECT al.id, al.action, al.entity_type, al.created_at, COALESCE(p.full_name, u.email, 'System') AS actor_name, c.name AS church_name FROM activity_logs al LEFT JOIN users u ON u.id = al.actor_id LEFT JOIN profiles p ON p.id = al.actor_id LEFT JOIN churches c ON c.id = al.church_id WHERE ${churchScope.sql} ORDER BY al.created_at DESC LIMIT 5`, churchScope.params);

    const newMembers = number(newMemberRows[0]?.total);
    const previousMembers = number(previousMemberRows[0]?.total);
    const attendance = number(attendanceRows[0]?.entries);
    const previousAttendance = number(previousAttendanceRows[0]?.entries);
    const visitors = number(attendanceRows[0]?.visitors);
    const previousVisitors = number(previousAttendanceRows[0]?.visitors);
    const newMap = new Map(newByChurch.map(item => [item.id, number(item.new_members)]));
    const attendanceMap = new Map(attendanceByChurch.map(item => [item.id, number(item.attendance)]));
    const churchesWithActivity = churchRows.map(item => ({ ...item, branch_count: number(item.branch_count), member_count: number(item.member_count), active_member_count: number(item.active_member_count), new_members: newMap.get(item.id) || 0, attendance: attendanceMap.get(item.id) || 0, finance: financeByChurch.filter(row => row.church_id === item.id) }));
    const totalChurches = number(churchCountRows[0]?.total);
    const totalMembers = number(memberCountRows[0]?.total);
    res.json({
      success: true,
      data: {
        context: { workspace, organisation },
        filters: { period: period.range, from: period.from, to: period.to, previous_from: period.previous_from, previous_to: period.previous_to, granularity: period.granularity, aggregation_interval: period.aggregation_interval, church_id: churchId, branch_id: branchId },
        options: { churches: scopeChurches, branches: scopeBranches },
        metrics: {
          total_churches: totalChurches, active_churches: number(churchCountRows[0]?.active), total_branches: number(branchCountRows[0]?.total), active_branches: number(branchCountRows[0]?.active), total_members: totalMembers, active_members: number(memberCountRows[0]?.active), administrators: number(administratorRows[0]?.total), new_members: newMembers, attendance, unique_attendees: number(attendanceRows[0]?.unique_attendees), visitors, upcoming_events: number(eventRows[0]?.total), pending_approvals: number(pendingRows[0]?.total),
        },
        comparisons: { new_members: { current: newMembers, previous: previousMembers, percentage: percentChange(newMembers, previousMembers) }, attendance: { current: attendance, previous: previousAttendance, percentage: percentChange(attendance, previousAttendance) }, visitors: { current: visitors, previous: previousVisitors, percentage: percentChange(visitors, previousVisitors) } },
        trends: { membership: membershipTrend.map(item => ({ ...item, new_members: number(item.new_members), active_members: number(item.active_members) })), attendance: attendanceTrend.map(item => ({ ...item, attendance: number(item.attendance), unique_attendees: number(item.unique_attendees), visitors: number(item.visitors) })), churches: churchTrend.map(item => ({ ...item, churches: number(item.churches) })), branches: branchTrend.map(item => ({ ...item, branches: number(item.branches) })), finance: financeTrend.map(item => ({ ...item, income_minor: number(item.income_minor), expense_minor: number(item.expense_minor) })) },
        distributions: { countries: countryRows.map(item => ({ ...item, churches: number(item.churches), members: number(item.members) })) },
        churches: churchesWithActivity,
        finance: { allowed: financeAllowed, by_currency: financeRows.map(item => ({ ...item, income_minor: number(item.income_minor), expense_minor: number(item.expense_minor) })) },
        sections: { upcoming_events: upcomingEvents, pending_requests: pendingRequests, recent_members: recentMembers, recent_churches: recentChurches, recent_branches: recentBranches, recent_activity: recentActivity },
        checklist: { register_first_church: totalChurches === 0, configure_first_church: totalChurches > 0 && scopeChurches.some(church => !church.city), invite_staff: number(administratorRows[0]?.total) < 2 },
      },
      error: null,
    });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, error: error.message, code: error.code || "ORGANISATION_ANALYTICS_FAILED" });
  }
});

app.post("/api/onboarding/:purpose/skip", requireAuth, async (req, res) => {
  try {
    const purpose = String(req.params.purpose || "").trim();
    if (!ONBOARDING_PURPOSES.has(purpose))
      return res
        .status(400)
        .json({
          error: "Invalid onboarding option",
          code: "INVALID_ONBOARDING_PURPOSE",
        });
    await db().execute(
      `INSERT INTO onboarding_purposes (id, user_id, purpose, status, started_at)
       VALUES (?, ?, ?, 'skipped', NOW())
       ON DUPLICATE KEY UPDATE status = 'skipped', updated_at = NOW()`,
      [newId(), req.user.id, purpose],
    );
    res.json({ data: { purpose, status: "skipped" }, error: null });
  } catch (error) {
    res
      .status(500)
      .json({ error: error.message, code: "ONBOARDING_SKIP_FAILED" });
  }
});

app.post("/api/auth/signup", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const password = String(req.body.password || "");
    const signupData = req.body.options?.data || {};
    const fullName = String(signupData.full_name || "").trim() || email;
    const phone = String(signupData.phone || "").trim() || null;
    const country = String(signupData.country || "").trim() || null;
    const countryCode = String(signupData.country_code || "").trim().toUpperCase() || null;
    const region = String(signupData.region || "").trim() || null;
    const city = String(signupData.city || "").trim() || null;
    const address = String(signupData.address || "").trim() || null;
    const accountType = ["individual", "organisation"].includes(String(signupData.account_type || "").trim().toLowerCase())
      ? String(signupData.account_type).trim().toLowerCase()
      : "individual";
    const requestedProducts = Array.isArray(signupData.products)
      ? [...new Set(signupData.products.map((value) => String(value).trim()).filter((value) => ["use_voice", "use_church_management"].includes(value)))]
      : [];
    const registrationMetadata = {
      account_type: accountType,
      products: requestedProducts,
      workspace_kind: String(signupData.workspace_kind || "personal_voice").trim() || "personal_voice",
      organisation_type: String(signupData.organisation_type || "church").trim() || "church",
      workspace_name: String(signupData.workspace_name || "").trim() || null,
      organisation_name: String(signupData.organisation_name || "").trim() || null,
      country,
      country_code: countryCode,
      region,
      city,
      address,
      official_email: String(signupData.official_email || "").trim().toLowerCase() || null,
      official_phone: String(signupData.official_phone || "").trim() || null,
      organisation_country: String(signupData.organisation_country || "").trim() || null,
      organisation_country_code: String(signupData.organisation_country_code || "").trim().toUpperCase() || null,
      organisation_region: String(signupData.organisation_region || "").trim() || null,
      organisation_city: String(signupData.organisation_city || "").trim() || null,
      organisation_address: String(signupData.organisation_address || "").trim() || null,
      postal_code: String(signupData.postal_code || "").trim() || null,
      website: String(signupData.website || "").trim() || null,
      currency: String(signupData.currency || "USD").trim().toUpperCase() || "USD",
      timezone: String(signupData.timezone || "UTC").trim() || "UTC",
      admin_position: String(signupData.admin_position || "").trim() || null,
      authorised_to_register: signupData.authorised_to_register === true,
      occupation: String(signupData.occupation || "").trim() || null,
      preferred_language: String(signupData.preferred_language || "").trim() || null,
      personal_timezone: String(signupData.personal_timezone || "").trim() || null,
    };
    if (!email || password.length < 8)
      return res
        .status(400)
        .json({
          error: "A valid email and an 8-character password are required",
        });
    if (!registrationMetadata.products.length)
      return res.status(400).json({ error: "Select at least one Shema product", code: "PRODUCT_SELECTION_REQUIRED" });
    if (!fullName || !phone || !country || !countryCode || !city)
      return res.status(400).json({ error: "Complete your required personal information", code: "PERSONAL_INFORMATION_REQUIRED" });
    if (accountType === "organisation" && (!registrationMetadata.organisation_name || !registrationMetadata.official_email || !registrationMetadata.official_phone || !registrationMetadata.organisation_country || !registrationMetadata.organisation_country_code || !registrationMetadata.organisation_city || !registrationMetadata.admin_position || !registrationMetadata.authorised_to_register))
      return res.status(400).json({ error: "Complete the organisation information and authority declaration", code: "ORGANISATION_INFORMATION_REQUIRED" });
    if (accountType === "individual" && requestedProducts.includes("use_church_management") && (!registrationMetadata.workspace_name || !registrationMetadata.official_email || !registrationMetadata.official_phone || !registrationMetadata.organisation_country || !registrationMetadata.organisation_country_code || !registrationMetadata.organisation_city || !registrationMetadata.authorised_to_register))
      return res.status(400).json({ error: "Complete the independent church information and authority declaration", code: "CHURCH_INFORMATION_REQUIRED" });
    const [existing] = await db().execute(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [email],
    );
    if (existing[0])
      return res.status(201).json({
        data: { verification_required: true, delivery_sent: false },
        error: null,
      });
    const id = newId();
    const hash = await passwordHash(password);
    const verificationCode = mobileCode();
    const officialEmail = (registrationMetadata.account_type === "organisation" || requestedProducts.includes("use_church_management"))
      ? registrationMetadata.official_email
      : null;
    const officialVerificationRequired = Boolean(
      (accountType === "organisation" || requestedProducts.includes("use_church_management")) &&
        officialEmail &&
        officialEmail !== email,
    );
    const officialVerificationCode = officialVerificationRequired ? mobileCode() : null;
    const connection = await db().getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        "INSERT INTO users (id, email, phone, country, region, city, address, password_hash, email_confirmed_at, account_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'pending_verification')",
        [id, email, phone, country, region, city, address, hash],
      );
      await connection.execute(
        "INSERT INTO profiles (id, full_name, role) VALUES (?, ?, ?)",
        [id, fullName, "operator"],
      );
      await connection.execute(
        `INSERT INTO onboarding_purposes (id, user_id, purpose, status, metadata_json, started_at)
         VALUES (?, ?, 'registration_profile', 'in_progress', ?, NOW())
         ON DUPLICATE KEY UPDATE metadata_json = VALUES(metadata_json), status = 'in_progress', updated_at = NOW()`,
        [newId(), id, JSON.stringify(registrationMetadata)],
      );
      await connection.execute(
        `INSERT INTO mobile_auth_tokens (id, user_id, email, token_hash, purpose, metadata_json, expires_at)
         VALUES (?, ?, ?, ?, 'web_signup_otp', ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))`,
        [
          newId(),
          id,
          email,
          mobileTokenHash(verificationCode),
          JSON.stringify({ name: fullName }),
        ],
      );
      if (officialVerificationRequired) {
        await connection.execute(
          `INSERT INTO mobile_auth_tokens (id, user_id, email, token_hash, purpose, metadata_json, expires_at)
           VALUES (?, ?, ?, ?, 'web_org_official_otp', ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))`,
          [
            newId(),
            id,
            officialEmail,
            mobileTokenHash(officialVerificationCode),
            JSON.stringify({ name: registrationMetadata.organisation_name || fullName, verification_type: "organisation_official_email" }),
          ],
        );
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    let delivery = { sent: false, configured: mailConfigured() };
    try {
      delivery = await sendEmailOtp({
        email,
        name: fullName,
        code: verificationCode,
      });
    } catch (mailError) {
      console.warn("[signup otp] delivery failed:", mailError.message);
    }
    let officialDelivery = { sent: false, configured: mailConfigured() };
    if (officialVerificationRequired) {
      try {
        officialDelivery = await sendEmailOtp({
          email: officialEmail,
          name: registrationMetadata.organisation_name || fullName,
          code: officialVerificationCode,
        });
      } catch (mailError) {
        console.warn("[organisation official otp] delivery failed:", mailError.message);
      }
    }
    // Keep the public signup response identical for new and existing email
    // addresses. The client verifies the supplied password through login and
    // obtains delivery/development details through the authenticated recovery
    // path, preventing account-existence enumeration at this endpoint.
    res.status(201).json({
      data: { verification_required: true, delivery_sent: false, official_verification_required: officialVerificationRequired, official_delivery_sent: officialDelivery.sent === true },
      error: null,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/api/auth/verify-otp", async (req, res) => {
  let connection;
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const code = String(req.body.code || "").trim();
    const officialVerification = String(req.body.purpose || "").trim().toLowerCase() === "official";
    const tokenPurpose = officialVerification ? "web_org_official_otp" : "web_signup_otp";
    const authenticatedOfficialUser = officialVerification ? await authUserFromRequest(req) : null;
    if (officialVerification && !authenticatedOfficialUser)
      return res.status(401).json({ error: "Sign in with the administrator account before verifying the organisation email", code: "AUTHENTICATION_REQUIRED" });
    if (!email || !/^\d{6}$/.test(code))
      return res
        .status(400)
        .json({
          error: "Enter the six-digit verification code",
          code: "VALIDATION_ERROR",
        });
    await enforceAuthRateLimit("verify_otp", email, req, {
      maxAttempts: 6,
      windowSeconds: 600,
      blockSeconds: 900,
    });
    connection = await db().getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT t.id, t.user_id
         FROM mobile_auth_tokens t
         JOIN users u ON u.id = t.user_id
        WHERE t.email = ? AND t.token_hash = ? AND t.purpose = ?
          AND t.consumed_at IS NULL AND t.expires_at > NOW()
          AND (? = 1 OR u.email_confirmed_at IS NULL)
        ORDER BY t.created_at DESC LIMIT 1`,
      [email, mobileTokenHash(code), tokenPurpose, officialVerification ? 1 : 0],
    );
    if (!rows[0] || (officialVerification && rows[0].user_id !== authenticatedOfficialUser.id)) {
      await connection.rollback();
      await enforceAuthRateLimit("verify_otp_failed", email, req, {
        maxAttempts: 6,
        windowSeconds: 600,
        blockSeconds: 900,
      });
      return res
        .status(400)
        .json({
          error: "That verification code is invalid or expired",
          code: "OTP_INVALID",
        });
    }
    if (officialVerification) {
      await connection.execute(
        `UPDATE onboarding_purposes
            SET metadata_json = JSON_SET(COALESCE(metadata_json, JSON_OBJECT()), '$.official_email_verified_at', DATE_FORMAT(NOW(), '%Y-%m-%dT%H:%i:%sZ')), updated_at = NOW()
          WHERE user_id = ? AND purpose = 'registration_profile'`,
        [rows[0].user_id],
      );
    } else {
      await connection.execute(
        "UPDATE users SET email_confirmed_at = NOW(), account_status = 'active' WHERE id = ?",
        [rows[0].user_id],
      );
    }
    await connection.execute(
      "UPDATE mobile_auth_tokens SET consumed_at = NOW() WHERE id = ?",
      [rows[0].id],
    );
    await connection.commit();
    await clearAuthRateLimit("verify_otp", email, req);
    await clearAuthRateLimit("verify_otp_failed", email, req);
    const user = await userWithProfile(rows[0].user_id);
    const sessionId = await createWebSession(user, req);
    const recovery = await registrationStateForUser(rows[0].user_id, user);
    const registrationMetadata = recovery?.registration?.metadata || {};
    const officialRequired = Boolean(
      (registrationMetadata.account_type === "organisation" || registrationMetadata.products?.includes?.("use_church_management")) &&
        registrationMetadata.official_email &&
        String(registrationMetadata.official_email).toLowerCase() !==
          String(user.email).toLowerCase() &&
        !registrationMetadata.official_email_verified_at,
    );
    res.json({
      data: {
        verified: true,
        user,
        session: { access_token: issueToken(user, "7d", sessionId), user },
        session_id: sessionId,
        official_verification_required: Boolean(officialRequired),
        official_verified: Boolean(registrationMetadata.official_email_verified_at),
      },
      error: null,
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    res
      .status(500)
      .json({ error: error.message, code: "OTP_VERIFICATION_FAILED" });
  } finally {
    connection?.release();
  }
});

app.post("/api/auth/resend-otp", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const officialVerification = String(req.body.purpose || "").trim().toLowerCase() === "official";
    const tokenPurpose = officialVerification ? "web_org_official_otp" : "web_signup_otp";
    const authenticatedOfficialUser = officialVerification ? await authUserFromRequest(req) : null;
    if (officialVerification && !authenticatedOfficialUser)
      return res.status(401).json({ error: "Sign in with the administrator account before resending this code", code: "AUTHENTICATION_REQUIRED" });
    await enforceAuthRateLimit("resend_otp", email, req, {
      maxAttempts: 3,
      windowSeconds: 900,
      blockSeconds: 900,
      cooldownSeconds: 60,
    });
    const [rows] = await db().execute(
      officialVerification
        ? `SELECT u.id, u.email_confirmed_at, p.full_name
             FROM mobile_auth_tokens t JOIN users u ON u.id = t.user_id LEFT JOIN profiles p ON p.id = u.id
            WHERE t.email = ? AND t.purpose = ? ORDER BY t.created_at DESC LIMIT 1`
        : `SELECT u.id, u.email_confirmed_at, p.full_name
             FROM users u LEFT JOIN profiles p ON p.id = u.id
            WHERE u.email = ? LIMIT 1`,
      officialVerification ? [email, tokenPurpose] : [email],
    );
    const user = rows[0];
    if (!user || (!officialVerification && user.email_confirmed_at) || (officialVerification && user.id !== authenticatedOfficialUser.id))
      return res
        .status(202)
        .json({ data: { accepted: true, delivery_sent: false }, error: null });
    const code = mobileCode();
    await db().execute(
      `UPDATE mobile_auth_tokens SET consumed_at = NOW()
        WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL`,
      [user.id, tokenPurpose],
    );
    await db().execute(
      `INSERT INTO mobile_auth_tokens (id, user_id, email, token_hash, purpose, metadata_json, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))`,
      [
        newId(),
        user.id,
        email,
        mobileTokenHash(code),
        tokenPurpose,
        JSON.stringify({ name: user.full_name || email }),
      ],
    );
    let delivery = { sent: false, configured: mailConfigured() };
    try {
      delivery = await sendEmailOtp({
        email,
        name: user.full_name || email,
        code,
      });
    } catch (mailError) {
      console.warn("[signup otp resend] delivery failed:", mailError.message);
    }
    res
      .status(202)
      .json({
        data: {
          accepted: true,
          delivery_sent: delivery.sent === true,
          ...(!delivery.sent && process.env.NODE_ENV !== "production"
            ? { development_code: code }
            : {}),
        },
        error: null,
      });
  } catch (error) {
    res.status(500).json({ error: error.message, code: "OTP_RESEND_FAILED" });
  }
});

// Public church self-registration. The registering representative becomes the
// first Church Administrator and receives access only to the new church.
app.post("/api/auth/church-register", async (req, res) => {
  let connection;
  try {
    const churchName = String(req.body.church_name || "").trim();
    const organisationName = String(
      req.body.organisation_name || churchName,
    ).trim();
    const fullName = String(req.body.full_name || "").trim();
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const password = String(req.body.password || "");
    const confirmPassword = String(req.body.confirm_password || "");
    const country = String(req.body.country || "").trim() || null;
    const countryCode =
      String(req.body.country_code || "")
        .trim()
        .toUpperCase()
        .slice(0, 2) || null;
    const region = String(req.body.region || "").trim() || null;
    const city = String(req.body.city || "").trim() || null;
    const address = String(req.body.address || "").trim() || null;
    const phone = String(req.body.phone || "").trim() || null;
    const timezone = String(req.body.timezone || "").trim() || "Africa/Lagos";
    const currency = billingCurrency(req.body.billing_currency);

    if (!churchName || !organisationName || !fullName || !email) {
      return res
        .status(400)
        .json({
          error: "Church name, administrator name and email are required",
          code: "VALIDATION_ERROR",
        });
    }
    if (password.length < 8)
      return res
        .status(400)
        .json({
          error: "Password must be at least 8 characters",
          code: "VALIDATION_ERROR",
        });
    if (password !== confirmPassword)
      return res
        .status(400)
        .json({ error: "Passwords do not match", code: "VALIDATION_ERROR" });
    if (!/^\S+@\S+\.\S+$/.test(email))
      return res
        .status(400)
        .json({
          error: "Enter a valid administrator email address",
          code: "VALIDATION_ERROR",
        });

    const [existing] = await db().execute(
      "SELECT id FROM users WHERE email = ? LIMIT 1",
      [email],
    );
    if (existing[0])
      return res
        .status(409)
        .json({
          error:
            "An account with this email already exists. Sign in or use another email.",
          code: "USER_ALREADY_EXISTS",
        });

    const organisationId = newId();
    const churchId = newId();
    const branchId = newId();
    const userId = newId();
    const organisationSlug = await uniqueSlug(
      "organizations",
      organisationName,
    );
    const churchSlug = await uniqueSlug("churches", churchName);
    const branchCode = normalizeDiscoveryCode(
      `${slugify(churchName).replaceAll("-", "").slice(0, 12) || "CHURCH"}-MAIN`,
    );
    const discoveryCode = normalizeDiscoveryCode(
      `${slugify(churchName).replaceAll("-", "").slice(0, 10) || "CHURCH"}-${randomBytes(3).toString("hex").toUpperCase()}`,
    );

    connection = await db().getConnection();
    await connection.beginTransaction();
    await connection.execute(
      `INSERT INTO organizations
       (id, name, slug, organization_type, country_code, country, region, city, address, contact_email, phone, primary_contact_name, primary_contact_email, billing_currency, platform_status)
       VALUES (?, ?, ?, 'church', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
      [
        organisationId,
        organisationName,
        organisationSlug,
        countryCode,
        country,
        region,
        city,
        address,
        email,
        phone,
        fullName,
        email,
        currency,
      ],
    );
    await connection.execute(
      `INSERT INTO churches
       (id, org_id, name, slug, contact_email, phone, country_code, country, region, city, address, timezone, billing_currency, platform_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
      [
        churchId,
        organisationId,
        churchName,
        churchSlug,
        email,
        phone,
        countryCode,
        country,
        region,
        city,
        address,
        timezone,
        currency,
      ],
    );
    await connection.execute(
      `INSERT INTO church_branches
       (id, church_id, name, code, address, country_code, country, region, city, phone, timezone, contact_email, discoverable, is_active)
       VALUES (?, ?, 'Main Branch', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`,
      [
        branchId,
        churchId,
        branchCode,
        address,
        countryCode,
        country,
        region,
        city,
        phone,
        timezone,
        email,
      ],
    );
    await connection.execute(
      `INSERT INTO church_mobile_settings
       (church_id, mobile_access_enabled, public_discoverable, self_registration_enabled, existing_activation_enabled, visitor_registration_enabled, membership_approval_mode, branch_selection_mode, discovery_code, public_contact_email, public_phone)
       VALUES (?, 1, 1, 1, 1, 1, 'manual', 'optional', ?, ?, ?)`,
      [churchId, discoveryCode, email, phone],
    );
    const rawVerificationToken = randomBytes(32).toString("hex");
    const verificationTokenHash = createHash("sha256")
      .update(rawVerificationToken)
      .digest("hex");
    await connection.execute(
      "INSERT INTO users (id, email, phone, country, region, city, address, password_hash, email_confirmed_at, account_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'pending_verification')",
      [
        userId,
        email,
        phone,
        country,
        region,
        city,
        address,
        await passwordHash(password),
      ],
    );
    await connection.execute(
      `INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at)
       VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 24 HOUR))`,
      [newId(), userId, verificationTokenHash],
    );
    await connection.execute(
      "INSERT INTO profiles (id, org_id, church_id, role, full_name) VALUES (?, ?, ?, 'church_admin', ?)",
      [userId, organisationId, churchId, fullName],
    );
    await connection.execute(
      `INSERT INTO access_assignments
       (id, user_id, role_name, scope_type, org_id, church_id, status, starts_at, created_by)
       VALUES (?, ?, 'church_admin', 'church', ?, ?, 'active', NOW(), ?)`,
      [newId(), userId, organisationId, churchId, userId],
    );
    await connection.commit();

    let delivery = { sent: false, configured: mailConfigured() };
    try {
      delivery = await sendEmailVerification({
        email,
        name: fullName,
        token: rawVerificationToken,
      });
    } catch (mailError) {
      console.warn("[email verification] delivery failed:", mailError.message);
    }
    res.status(201).json({
      data: {
        verification_required: true,
        delivery_sent: delivery.sent === true,
        organisation: {
          id: organisationId,
          name: organisationName,
          slug: organisationSlug,
        },
        church: { id: churchId, name: churchName, slug: churchSlug },
        branch: { id: branchId, name: "Main Branch", code: branchCode },
        church_code: discoveryCode,
        ...(!delivery.sent && process.env.NODE_ENV !== "production"
          ? { development_token: rawVerificationToken }
          : {}),
      },
      error: null,
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    res
      .status(error.code === "ER_DUP_ENTRY" ? 409 : error.status || 500)
      .json({
        error: error.message,
        code: error.code || "CHURCH_REGISTRATION_FAILED",
      });
  } finally {
    connection?.release();
  }
});

app.post("/api/auth/verify-email", async (req, res) => {
  let connection;
  try {
    const token = String(req.body.token || "").trim();
    if (!token)
      return res
        .status(400)
        .json({
          error: "Verification token is required",
          code: "VALIDATION_ERROR",
        });
    const tokenHash = createHash("sha256").update(token).digest("hex");
    connection = await db().getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT id, user_id
         FROM email_verification_tokens
        WHERE token_hash = ? AND consumed_at IS NULL AND expires_at > NOW()
        LIMIT 1`,
      [tokenHash],
    );
    if (!rows[0]) {
      await connection.rollback();
      return res
        .status(400)
        .json({
          error: "This verification link is invalid or expired",
          code: "INVALID_VERIFICATION_TOKEN",
        });
    }
    await connection.execute(
      "UPDATE users SET email_confirmed_at = NOW(), account_status = 'active' WHERE id = ?",
      [rows[0].user_id],
    );
    await connection.execute(
      "UPDATE email_verification_tokens SET consumed_at = NOW() WHERE id = ?",
      [rows[0].id],
    );
    await connection.commit();
    res.json({ data: { verified: true }, error: null });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    res
      .status(500)
      .json({ error: error.message, code: "EMAIL_VERIFICATION_FAILED" });
  } finally {
    connection?.release();
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    await enforceAuthRateLimit("login", email, req, {
      maxAttempts: 5,
      windowSeconds: 900,
      blockSeconds: 900,
    });
    const [rows] = await db().execute(
      "SELECT * FROM users WHERE email = ? LIMIT 1",
      [email],
    );
    const userRow = rows[0];
    if (
      !userRow ||
      !(await passwordMatches(
        String(req.body.password || ""),
        userRow.password_hash,
      ))
    ) {
      await enforceAuthRateLimit("login_failed", email, req, {
        maxAttempts: 5,
        windowSeconds: 900,
        blockSeconds: 900,
      });
      return res.status(401).json({ error: "Email or password is incorrect" });
    }
    await clearAuthRateLimit("login", email, req);
    await clearAuthRateLimit("login_failed", email, req);
    if (userRow.account_status === "suspended")
      return res
        .status(403)
        .json({
          error: "This account has been suspended. Contact your administrator.",
          code: "ACCOUNT_SUSPENDED",
        });
    if (!userRow.email_confirmed_at) {
      const pendingUser = await userWithProfile(userRow.id);
      const recovery = await registrationStateForUser(userRow.id, pendingUser);
      return res
        .status(403)
        .json({
          error:
            "Please confirm your email before signing in. Check your inbox for the verification link.",
          code: "EMAIL_NOT_CONFIRMED",
          data: { recovery },
        });
    }
    const user = await userWithProfile(userRow.id);
    const recovery = await registrationStateForUser(userRow.id, user);
    await db().execute("UPDATE users SET last_login_at = NOW() WHERE id = ?", [
      userRow.id,
    ]);
    const sessionId = await createWebSession(user, req);
    res.json({
      data: {
        user,
        session: { access_token: issueToken(user, "7d", sessionId), user },
        session_id: sessionId,
        recovery,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post(
  "/api/admin/users",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const email = String(req.body.email || "")
        .trim()
        .toLowerCase();
      const fullName = String(req.body.full_name || "").trim() || email;
      const password = String(req.body.password || "");
      const role = String(req.body.role || "operator");
      const orgId = req.body.org_id || null;
      const churchId = req.body.church_id || null;
      const branchId = req.body.branch_id || null;
      if (!email || password.length < 8)
        return res
          .status(400)
          .json({ error: "Email and an 8-character password are required" });
      if (!VALID_ROLES.has(role))
        return res.status(400).json({ error: "That role is not available" });
      if (churchId && !orgId)
        return res
          .status(400)
          .json({ error: "A church must belong to an organization" });
      if (churchId) {
        const [churchRows] = await db().execute(
          "SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1",
          [churchId, orgId],
        );
        if (!churchRows[0])
          return res
            .status(400)
            .json({
              error:
                "The selected church does not belong to the selected organization",
            });
      }
      if (branchId) {
        const [branchRows] = await db().execute(
          "SELECT id, church_id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1",
          [branchId, churchId],
        );
        if (!branchRows[0])
          return res
            .status(400)
            .json({
              error:
                "The selected branch does not belong to the selected church",
            });
      }
      const [existing] = await db().execute(
        "SELECT id FROM users WHERE email = ? LIMIT 1",
        [email],
      );
      if (existing[0])
        return res
          .status(409)
          .json({ error: "A user with this email already exists" });
      const id = newId();
      const connection = await db().getConnection();
      try {
        await connection.beginTransaction();
        await connection.execute(
          "INSERT INTO users (id, email, password_hash, email_confirmed_at) VALUES (?, ?, ?, NOW())",
          [id, email, await passwordHash(password)],
        );
        await connection.execute(
          "INSERT INTO profiles (id, full_name, role, org_id, church_id) VALUES (?, ?, ?, ?, ?)",
          [id, fullName, role, orgId, churchId],
        );
        if (branchId)
          await connection.execute(
            "INSERT INTO church_memberships (id, church_id, user_id, branch_id, membership_role, status) VALUES (?, ?, ?, ?, ?, ?)",
            [newId(), churchId, id, branchId, role, "active"],
          );
        await connection.commit();
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
      await writePlatformAudit(req, {
        action: "user.created",
        entityType: "users",
        entityId: id,
        metadata: {
          role,
          org_id: orgId,
          church_id: churchId,
          branch_assigned: Boolean(branchId),
        },
      });
      res
        .status(201)
        .json({ data: { user: await userWithProfile(id) }, error: null });
    } catch (error) {
      res
        .status(error.code === "ER_DUP_ENTRY" ? 409 : 400)
        .json({ error: error.message });
    }
  },
);

app.get("/api/auth/me", requireAuth, (req, res) =>
  res.json({ data: { user: req.user, session: { user: req.user } } }),
);
app.post("/api/auth/signout", (_req, res) => res.json({ data: {} }));

app.post("/api/auth/password", requireAuth, async (req, res) => {
  if (String(req.body.password || "").length < 8)
    return res
      .status(400)
      .json({ error: "Password must be at least 8 characters" });
  await db().execute("UPDATE users SET password_hash = ? WHERE id = ?", [
    await passwordHash(req.body.password),
    req.user.id,
  ]);
  res.json({ data: { user: await userWithProfile(req.user.id) } });
});

app.post("/api/auth/reset-password", async (req, res) => {
  const email = String(req.body.email || "")
    .trim()
    .toLowerCase();
  const responseData = { accepted: true, delivered: false };
  try {
    if (email) {
      const [users] = await db().execute(
        "SELECT id, email FROM users WHERE email = ? LIMIT 1",
        [email],
      );
      if (users[0]) {
        const rawToken = randomBytes(32).toString("hex");
        const tokenHash = createHash("sha256").update(rawToken).digest("hex");
        await db().execute(
          "UPDATE password_reset_tokens SET consumed_at = NOW() WHERE user_id = ? AND consumed_at IS NULL",
          [users[0].id],
        );
        await db().execute(
          "INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 30 MINUTE))",
          [newId(), users[0].id, tokenHash],
        );
        try {
          const delivery = await sendPasswordReset({
            email: users[0].email,
            token: rawToken,
          });
          responseData.delivered = Boolean(delivery.sent);
        } catch (mailError) {
          console.warn(
            `[mailer] password reset was not delivered: ${mailError.message}`,
          );
        }
        if (process.env.NODE_ENV !== "production")
          responseData.development_token = rawToken;
      }
    }
    // Keep this response identical for known and unknown emails to avoid account enumeration.
    return res
      .status(202)
      .json({ success: true, data: responseData, error: null });
  } catch (error) {
    console.error(`[auth] password reset request failed: ${error.message}`);
    return res
      .status(202)
      .json({ success: true, data: responseData, error: null });
  }
});

app.post("/api/auth/reset-password/complete", async (req, res) => {
  try {
    const token = String(req.body.token || "").trim();
    const password = String(req.body.password || "");
    const confirm = String(req.body.confirm_password || req.body.confirm || "");
    if (!token || password.length < 8 || password !== confirm)
      return res
        .status(400)
        .json({
          error:
            "A valid reset token and matching password of at least eight characters are required",
        });
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const [rows] = await db().execute(
      "SELECT id, user_id FROM password_reset_tokens WHERE token_hash = ? AND consumed_at IS NULL AND expires_at > NOW() LIMIT 1",
      [tokenHash],
    );
    if (!rows[0])
      return res
        .status(400)
        .json({
          error: "This reset link is invalid, expired or has already been used",
        });
    const connection = await db().getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        "UPDATE users SET password_hash = ?, email_confirmed_at = COALESCE(email_confirmed_at, NOW()) WHERE id = ?",
        [await passwordHash(password), rows[0].user_id],
      );
      await connection.execute(
        "UPDATE password_reset_tokens SET consumed_at = NOW() WHERE id = ?",
        [rows[0].id],
      );
      await connection.execute(
        "UPDATE access_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL",
        [rows[0].user_id],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    res.json({ success: true, data: { reset: true }, error: null });
  } catch (error) {
    res
      .status(error.status || 400)
      .json({ error: error.message, code: error.code });
  }
});

app.post("/api/auth/accept-admin-invitation", async (req, res) => {
  try {
    const token = String(req.body.token || "").trim();
    const password = String(req.body.password || "");
    const confirm = String(req.body.confirm_password || req.body.confirm || "");
    if (!token || password.length < 8 || password !== confirm)
      return res
        .status(400)
        .json({
          error:
            "A valid invitation token and matching password of at least eight characters are required",
        });
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const [rows] = await db().execute(
      `SELECT i.id AS invitation_id, i.email, i.expires_at, u.id AS user_id FROM access_invitations i JOIN users u ON u.email = i.email WHERE i.token_hash = ? AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > NOW() LIMIT 1`,
      [tokenHash],
    );
    if (!rows[0])
      return res
        .status(400)
        .json({
          error: "This invitation is invalid, expired or has already been used",
        });
    const connection = await db().getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        "UPDATE users SET password_hash = ?, email_confirmed_at = COALESCE(email_confirmed_at, NOW()), account_status = 'active' WHERE id = ?",
        [await passwordHash(password), rows[0].user_id],
      );
      await connection.execute(
        "UPDATE access_invitations SET accepted_at = NOW() WHERE id = ?",
        [rows[0].invitation_id],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    const user = await userWithProfile(rows[0].user_id);
    const sessionId = await createWebSession(user, req);
    res.json({
      success: true,
      data: {
        user,
        session: { access_token: issueToken(user, "7d", sessionId), user },
        session_id: sessionId,
      },
      error: null,
    });
  } catch (error) {
    res
      .status(error.status || 400)
      .json({ error: error.message, code: error.code });
  }
});

app.get(
  "/api/admin/stripe/settings",
  requireAuth,
  requireSuperAdmin,
  async (_req, res) => {
    const config = await stripeConfig();
    const transcription = await transcriptionConfig();
    res.json({
      data: {
        enabled: config.enabled,
        mode: config.mode,
        publishable_key: config.publishableKey,
        has_secret_key: config.hasSecretKey,
        has_webhook_secret: config.hasWebhookSecret,
        transcription_enabled: transcription.enabled,
        transcription_model: transcription.model,
        has_transcription_key: transcription.hasApiKey,
        encryption_configured: encryptionConfigured(),
        updated_at: config.updatedAt,
      },
    });
  },
);

app.post(
  "/api/admin/encryption-key/generate",
  requireAuth,
  requireSuperAdmin,
  (_req, res) => {
    if (encryptionConfigured())
      return res
        .status(409)
        .json({ error: "A platform encryption key is already configured" });
    res.json({ data: { key: generateEncryptionKey() }, error: null });
  },
);

app.post(
  "/api/admin/stripe/settings",
  requireAuth,
  requireSuperAdmin,
  async (req, res) => {
    try {
      const [rows] = await db().execute(
        "SELECT * FROM platform_integrations WHERE id = 1 LIMIT 1",
      );
      const current = rows[0] || {};
      if (String(req.body.platform_encryption_key || "").trim()) {
        await persistEncryptionKey(req.body.platform_encryption_key, {
          hasStoredSecrets: Boolean(
            current.stripe_secret_ciphertext ||
            current.stripe_webhook_ciphertext ||
            current.openai_transcription_ciphertext,
          ),
        });
      }
      const secretCipher = String(req.body.secret_key || "").trim()
        ? encryptSecret(req.body.secret_key)
        : current.stripe_secret_ciphertext || null;
      const webhookCipher = String(req.body.webhook_secret || "").trim()
        ? encryptSecret(req.body.webhook_secret)
        : current.stripe_webhook_ciphertext || null;
      const transcriptionCipher = String(
        req.body.transcription_key || "",
      ).trim()
        ? encryptSecret(req.body.transcription_key)
        : current.openai_transcription_ciphertext || null;
      const mode = ["test", "live"].includes(String(req.body.mode))
        ? String(req.body.mode)
        : "test";
      const transcriptionModel = [
        "gpt-transcribe",
        "gpt-4o-transcribe",
        "gpt-4o-mini-transcribe",
      ].includes(String(req.body.transcription_model))
        ? String(req.body.transcription_model)
        : "gpt-transcribe";
      await db().execute(
        `INSERT INTO platform_integrations (id, stripe_enabled, stripe_mode, stripe_publishable_key, stripe_secret_ciphertext, stripe_webhook_ciphertext, transcription_enabled, transcription_model, openai_transcription_ciphertext, updated_by)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE stripe_enabled = VALUES(stripe_enabled), stripe_mode = VALUES(stripe_mode), stripe_publishable_key = VALUES(stripe_publishable_key), stripe_secret_ciphertext = VALUES(stripe_secret_ciphertext), stripe_webhook_ciphertext = VALUES(stripe_webhook_ciphertext), transcription_enabled = VALUES(transcription_enabled), transcription_model = VALUES(transcription_model), openai_transcription_ciphertext = VALUES(openai_transcription_ciphertext), updated_by = VALUES(updated_by)`,
        [
          req.body.enabled ? 1 : 0,
          mode,
          String(req.body.publishable_key || "").trim() ||
            current.stripe_publishable_key ||
            null,
          secretCipher,
          webhookCipher,
          req.body.transcription_enabled ? 1 : 0,
          transcriptionModel,
          transcriptionCipher,
          req.user.id,
        ],
      );
      await writePlatformAudit(req, {
        action: "platform.integrations.updated",
        entityType: "platform_integrations",
        entityId: "1",
        metadata: {
          stripe_enabled: Boolean(req.body.enabled),
          stripe_mode: mode,
          transcription_enabled: Boolean(req.body.transcription_enabled),
          transcription_model: transcriptionModel,
          transcription_key_updated: Boolean(
            String(req.body.transcription_key || "").trim(),
          ),
        },
      });
      const config = await stripeConfig();
      const transcription = await transcriptionConfig();
      res.json({
        data: {
          enabled: config.enabled,
          mode: config.mode,
          publishable_key: config.publishableKey,
          has_secret_key: config.hasSecretKey,
          has_webhook_secret: config.hasWebhookSecret,
          transcription_enabled: transcription.enabled,
          transcription_model: transcription.model,
          has_transcription_key: transcription.hasApiKey,
          encryption_configured: encryptionConfigured(),
          updated_at: config.updatedAt,
        },
      });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },
);

app.post("/api/billing/checkout-session", requireAuth, async (req, res) => {
  try {
    if (
      !["super_admin", "org_admin", "church_admin", "finance_admin"].includes(
        req.user.role,
      ) &&
      !(await hasPermission(req.user, "subscriptions.manage"))
    )
      return res
        .status(403)
        .json({ error: "Permission required: subscriptions.manage" });
    const churchId = req.body.church_id || req.user.church_id;
    const planId = req.body.plan_id;
    const [churchRows] = await db().execute(
      "SELECT c.id, c.org_id, c.name, c.billing_currency, o.billing_currency AS organisation_currency FROM churches c JOIN organizations o ON o.id = c.org_id WHERE c.id = ? LIMIT 1",
      [churchId],
    );
    const church = churchRows[0];
    if (!church) return res.status(400).json({ error: "Church not found" });
    await assertWorkspaceEntity(req.user, { churchId }, "write");
    if (req.user.role === "org_admin" && church.org_id !== req.user.org_id)
      return res
        .status(403)
        .json({ error: "Church is outside your organization" });
    if (
      !["super_admin", "org_admin"].includes(req.user.role) &&
      req.user.church_id !== church.id
    )
      return res
        .status(403)
        .json({ error: "Church is outside your access scope" });
    const [planRows] = await db().execute(
      "SELECT * FROM subscription_plans WHERE id = ? AND is_active = 1 LIMIT 1",
      [planId],
    );
    const plan = planRows[0];
    if (!plan || Number(plan.price_minor) <= 0)
      return res
        .status(400)
        .json({ error: "Choose an active paid plan before starting checkout" });
    const effectiveBillingCurrency = String(
      church.billing_currency || church.organisation_currency || "NGN",
    ).toUpperCase();
    if (String(plan.currency || "").toUpperCase() !== effectiveBillingCurrency)
      return res
        .status(400)
        .json({
          error: `The selected plan uses ${plan.currency}, but this church bills in ${effectiveBillingCurrency}`,
          code: "BILLING_CURRENCY_MISMATCH",
        });
    const { client, config } = await stripeClient();
    if (!client)
      return res
        .status(503)
        .json({
          error:
            "Stripe is not enabled or the server-side secret key is missing",
        });
    const baseUrl =
      process.env.APP_BASE_URL || req.headers.origin || "http://localhost:5173";
    const session = await client.checkout.sessions.create({
      mode: "subscription",
      customer_email: req.user.email,
      client_reference_id: church.id,
      line_items: [
        {
          price_data: {
            currency: String(plan.currency || "NGN").toLowerCase(),
            unit_amount: Number(plan.price_minor),
            product_data: {
              name: plan.name,
              description: plan.description || undefined,
            },
            recurring: {
              interval: plan.billing_interval === "year" ? "year" : "month",
            },
          },
          quantity: 1,
        },
      ],
      metadata: { church_id: church.id, plan_id: plan.id },
      subscription_data: {
        metadata: { church_id: church.id, plan_id: plan.id },
      },
      success_url: `${baseUrl}/dashboard?billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/dashboard?billing=cancelled`,
    });
    res.json({
      data: { url: session.url, session_id: session.id, mode: config.mode },
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

function stripeDate(unixSeconds) {
  return unixSeconds
    ? new Date(Number(unixSeconds) * 1000)
        .toISOString()
        .slice(0, 19)
        .replace("T", " ")
    : null;
}

app.post("/api/stripe/webhook", async (req, res) => {
  try {
    const config = await stripeConfig();
    if (!config.secretKey || !config.webhookSecret)
      return res.status(503).send("Stripe webhook is not configured");
    const signature = req.headers["stripe-signature"];
    const stripe = new (await import("stripe")).default(config.secretKey);
    const event = stripe.webhooks.constructEvent(
      req.body,
      signature,
      config.webhookSecret,
    );
    const [existing] = await db().execute(
      "SELECT id FROM subscription_events WHERE provider_event_id = ? LIMIT 1",
      [event.id],
    );
    if (existing[0]) return res.json({ received: true, duplicate: true });
    const object = event.data.object || {};
    const metadata = object.metadata || {};
    const churchId = metadata.church_id || null;
    await db().execute(
      "INSERT INTO subscription_events (id, church_id, provider, event_type, provider_event_id, payload_json, processed_at) VALUES (?, ?, ?, ?, ?, ?, NOW())",
      [
        newId(),
        churchId,
        "stripe",
        event.type,
        event.id,
        JSON.stringify(event),
      ],
    );
    if (
      event.type === "checkout.session.completed" &&
      churchId &&
      metadata.plan_id
    ) {
      const subscriptionId =
        typeof object.subscription === "string"
          ? object.subscription
          : object.subscription?.id || null;
      const customerId =
        typeof object.customer === "string"
          ? object.customer
          : object.customer?.id || null;
      await db().execute(
        `INSERT INTO church_subscriptions (id, church_id, plan_id, status, provider, provider_customer_id, provider_subscription_id)
         VALUES (?, ?, ?, 'active', 'stripe', ?, ?)
         ON DUPLICATE KEY UPDATE plan_id = VALUES(plan_id), status = VALUES(status), provider = VALUES(provider), provider_customer_id = VALUES(provider_customer_id), provider_subscription_id = VALUES(provider_subscription_id)`,
        [newId(), churchId, metadata.plan_id, customerId, subscriptionId],
      );
    }
    if (
      [
        "customer.subscription.created",
        "customer.subscription.updated",
        "customer.subscription.deleted",
      ].includes(event.type)
    ) {
      const subscriptionId = object.id;
      const status = event.type.endsWith(".deleted")
        ? "cancelled"
        : object.status || "incomplete";
      await db().execute(
        "UPDATE church_subscriptions SET status = ?, provider_customer_id = COALESCE(?, provider_customer_id), current_period_start = ?, current_period_end = ? WHERE provider_subscription_id = ?",
        [
          status,
          typeof object.customer === "string" ? object.customer : null,
          stripeDate(object.current_period_start),
          stripeDate(object.current_period_end),
          subscriptionId,
        ],
      );
    }
    if (event.type === "invoice.payment_failed" && object.customer)
      await db().execute(
        "UPDATE church_subscriptions SET status = 'past_due' WHERE provider_customer_id = ?",
        [
          typeof object.customer === "string"
            ? object.customer
            : object.customer.id,
        ],
      );
    if (event.type === "invoice.paid" && object.customer)
      await db().execute(
        "UPDATE church_subscriptions SET status = 'active' WHERE provider_customer_id = ?",
        [
          typeof object.customer === "string"
            ? object.customer
            : object.customer.id,
        ],
      );
    res.json({ received: true });
  } catch (error) {
    res.status(400).send(`Webhook Error: ${error.message}`);
  }
});

function safeMediaFileName(value, mimeType) {
  const input = path.basename(String(value || "recording"));
  const cleaned =
    input
      .replace(/[^a-zA-Z0-9._-]/g, "-")
      .replace(/-+/g, "-")
      .slice(0, 160) || "recording";
  if (path.extname(cleaned)) return cleaned;
  const extension = String(mimeType || "").includes("mp4")
    ? ".mp4"
    : String(mimeType || "").includes("wav")
      ? ".wav"
      : ".webm";
  return `${cleaned}${extension}`;
}

function storedMediaPath(storageUrl) {
  if (!String(storageUrl || "").startsWith("/media/")) return null;
  const root = path.resolve(MEDIA_ROOT);
  const candidate = path.resolve(
    root,
    String(storageUrl).slice("/media/".length),
  );
  return candidate === root || candidate.startsWith(`${root}${path.sep}`)
    ? candidate
    : null;
}

app.get("/api/media/:mediaId", async (req, res) => {
  try {
    const [rows] = await db().execute(
      `SELECT sm.id, sm.storage_url, sm.mime_type, sm.file_name, sm.publication_status, s.status AS sermon_status FROM sermon_media sm JOIN sermons s ON s.id = sm.sermon_id WHERE sm.id = ? LIMIT 1`,
      [req.params.mediaId],
    );
    const media = rows[0];
    if (!media) return res.status(404).json({ error: "Media not found" });
    if (!(
      media.publication_status === "published" &&
      media.sermon_status === "published"
    ))
      return res.status(404).json({ error: "Media not publicly available" });
    const filePath = storedMediaPath(media.storage_url);
    if (!filePath)
      return res.status(404).json({ error: "Media file is unavailable" });
    res
      .type(media.mime_type || path.extname(media.file_name || ""))
      .sendFile(filePath);
  } catch (error) {
    res.status(404).json({ error: error.message });
  }
});

app.post(
  "/api/sermons/:sermonId/media-upload",
  requireAuth,
  express.raw({
    type: ["audio/*", "video/*", "application/octet-stream"],
    limit: "100mb",
  }),
  async (req, res) => {
    try {
      if (!(await hasPermission(req.user, "sermons.manage")))
        return res
          .status(403)
          .json({ error: "Permission required: sermons.manage" });
      const scope = scopeFor("sermons", req.user, "select");
      const [sermonRows] = await db().execute(
        `SELECT id, church_id, branch_id, title FROM sermons WHERE id = ? AND ${scope.sql} LIMIT 1`,
        [req.params.sermonId, ...scope.params],
      );
      const sermon = sermonRows[0];
      if (!sermon)
        return res
          .status(404)
          .json({ error: "Sermon not found or outside your access scope" });
      await assertWorkspaceEntity(req.user, sermon, "write");
      if (!Buffer.isBuffer(req.body) || !req.body.length)
        return res
          .status(400)
          .json({ error: "The uploaded recording is empty" });
      const mimeType = String(
        req.headers["content-type"] || "application/octet-stream",
      )
        .split(";")[0]
        .toLowerCase();
      const mediaType = mimeType.startsWith("video/") ? "video" : "audio";
      const fileName = safeMediaFileName(req.headers["x-file-name"], mimeType);
      const folder = path.join(
        MEDIA_ROOT,
        "sermons",
        sermon.church_id,
        sermon.id,
      );
      await fs.mkdir(folder, { recursive: true });
      const storedName = `${Date.now()}-${fileName}`;
      await fs.writeFile(path.join(folder, storedName), req.body);
      const storageUrl = `/media/sermons/${sermon.church_id}/${sermon.id}/${storedName}`;
      const id = newId();
      await db().execute(
        `INSERT INTO sermon_media
        (id, sermon_id, church_id, branch_id, media_type, file_name, mime_type, storage_url, duration_seconds, file_size_bytes, processing_status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?)`,
        [
          id,
          sermon.id,
          sermon.church_id,
          sermon.branch_id || null,
          mediaType,
          fileName,
          mimeType,
          storageUrl,
          Number(req.headers["x-duration-seconds"] || 0) || null,
          req.body.length,
          req.user.id,
        ],
      );
      await writeAuditLog(req, {
        action: "sermon.media_uploaded",
        entityType: "sermon_media",
        entityId: id,
        churchId: sermon.church_id,
        metadata: {
          media_type: mediaType,
          mime_type: mimeType,
          file_size_bytes: req.body.length,
        },
      });
      res
        .status(201)
        .json({
          data: {
            id,
            sermon_id: sermon.id,
            church_id: sermon.church_id,
            branch_id: sermon.branch_id || null,
            media_type: mediaType,
            file_name: fileName,
            mime_type: mimeType,
            storage_url: `/api/media/${id}`,
            duration_seconds:
              Number(req.headers["x-duration-seconds"] || 0) || null,
            file_size_bytes: req.body.length,
            processing_status: "ready",
          },
          error: null,
        });
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message });
    }
  },
);

app.post("/api/sermons/:sermonId/transcribe", requireAuth, async (req, res) => {
  let jobId = null;
  try {
    if (!(await hasPermission(req.user, "sermons.manage")))
      return res
        .status(403)
        .json({ error: "Permission required: sermons.manage" });
    const transcription = await transcriptionConfig();
    if (!transcription.enabled || !transcription.apiKey)
      return res
        .status(503)
        .json({
          error:
            "Automatic transcription is not enabled or no provider key is configured. Configure it in Superadmin → Stripe and integrations, or use browser recognition/manual transcript entry.",
        });
    const scope = scopeFor("sermons", req.user, "select");
    const [sermonRows] = await db().execute(
      `SELECT id, church_id, branch_id, title FROM sermons WHERE id = ? AND ${scope.sql} LIMIT 1`,
      [req.params.sermonId, ...scope.params],
    );
    const sermon = sermonRows[0];
    if (!sermon)
      return res
        .status(404)
        .json({ error: "Sermon not found or outside your access scope" });
    await assertWorkspaceEntity(req.user, sermon, "write");
    let media;
    if (req.body.media_id) {
      const [mediaRows] = await db().execute(
        "SELECT * FROM sermon_media WHERE id = ? AND sermon_id = ? LIMIT 1",
        [req.body.media_id, sermon.id],
      );
      media = mediaRows[0];
    } else {
      const [mediaRows] = await db().execute(
        "SELECT * FROM sermon_media WHERE sermon_id = ? AND media_type IN ('audio', 'video') AND processing_status = 'ready' ORDER BY created_at DESC LIMIT 1",
        [sermon.id],
      );
      media = mediaRows[0];
    }
    if (!media?.storage_url)
      return res
        .status(400)
        .json({
          error:
            "Attach a stored audio or video recording before requesting transcription",
        });
    if (!media.storage_url.startsWith("/media/"))
      return res
        .status(400)
        .json({
          error: "This media record does not point to a local uploaded file",
        });
    const mediaPath = storedMediaPath(media.storage_url);
    if (!mediaPath)
      return res.status(400).json({ error: "Invalid media storage path" });
    const audioBuffer = await fs.readFile(mediaPath);
    const jobType = "transcribe";
    jobId = newId();
    await db().execute(
      `INSERT INTO sermon_processing_jobs
        (id, sermon_id, church_id, branch_id, job_type, provider, status, input_json, requested_by)
       VALUES (?, ?, ?, ?, ?, 'openai', 'processing', ?, ?)`,
      [
        jobId,
        sermon.id,
        sermon.church_id,
        sermon.branch_id || null,
        jobType,
        JSON.stringify({ media_id: media.id, model: transcription.model }),
        req.user.id,
      ],
    );
    const form = new FormData();
    form.append(
      "file",
      new Blob([audioBuffer], {
        type: media.mime_type || "application/octet-stream",
      }),
      media.file_name || "sermon-recording",
    );
    form.append("model", transcription.model);
    const transcriptionResponse = await fetch(
      "https://api.openai.com/v1/audio/transcriptions",
      {
        method: "POST",
        headers: { Authorization: `Bearer ${transcription.apiKey}` },
        body: form,
      },
    );
    const transcriptionBody = await transcriptionResponse
      .json()
      .catch(() => ({}));
    if (!transcriptionResponse.ok)
      throw new Error(
        transcriptionBody.error?.message ||
          `Transcription provider returned ${transcriptionResponse.status}`,
      );
    const text = String(transcriptionBody.text || "").trim();
    if (!text) throw new Error("The transcription provider returned no text");
    const transcriptId = newId();
    await db().execute(
      `INSERT INTO sermon_transcripts
        (id, sermon_id, media_id, church_id, branch_id, transcript_text, language_code, source, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ai', 'draft', ?)`,
      [
        transcriptId,
        sermon.id,
        media.id,
        sermon.church_id,
        sermon.branch_id || null,
        text,
        transcriptionBody.languages?.[0]?.code || "en",
        req.user.id,
      ],
    );
    await db().execute(
      "UPDATE sermon_processing_jobs SET status = 'completed', output_json = ?, completed_at = NOW() WHERE id = ?",
      [
        JSON.stringify({
          transcript_id: transcriptId,
          model: transcription.model,
          languages: transcriptionBody.languages || [],
        }),
        jobId,
      ],
    );
    await writeAuditLog(req, {
      action: "sermon.transcribed",
      entityType: "sermon_transcripts",
      entityId: transcriptId,
      churchId: sermon.church_id,
      metadata: {
        provider: "openai",
        model: transcription.model,
        media_id: media.id,
      },
    });
    res
      .status(201)
      .json({
        data: {
          transcript_id: transcriptId,
          job_id: jobId,
          status: "draft",
          source: "ai",
          text,
        },
        error: null,
      });
  } catch (error) {
    if (jobId)
      await db()
        .execute(
          "UPDATE sermon_processing_jobs SET status = 'failed', error_message = ? WHERE id = ?",
          [error.message, jobId],
        )
        .catch(() => {});
    res.status(error.status || 400).json({ error: error.message });
  }
});

function localSermonProcessing(text, jobType) {
  const clean = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
  const paragraphs = String(text || "")
    .split(/\n\s*\n/)
    .map((value) => value.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (jobType === "summary")
    return (
      sentences.slice(0, 4).join(" ") ||
      "No summary could be created from the transcript."
    );
  if (jobType === "outline")
    return (
      (paragraphs.length ? paragraphs : sentences)
        .slice(0, 8)
        .map((value, index) => `${index + 1}. ${value}`)
        .join("\n") || "No outline could be created from the transcript."
    );
  if (jobType === "key_points")
    return (
      sentences
        .slice(0, 8)
        .map((value) => `• ${value}`)
        .join("\n") || "No key points could be created from the transcript."
    );
  if (jobType === "reference_extract") {
    const books =
      "(?:Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|Matthew|Mark|Luke|John|Acts|Romans|Corinthians|Galatians|Ephesians|Philippians|Colossians|Hebrews|James|Peter|Jude|Revelation)";
    const matches =
      clean.match(
        new RegExp(
          `\\b${books}\\s+\\d{1,3}:\\d{1,3}(?:[-–]\\d{1,3})?\\b`,
          "gi",
        ),
      ) || [];
    return (
      [...new Set(matches)].join("\n") ||
      "No explicit Bible references were found in the transcript."
    );
  }
  return "Audio transcription is not run by the local text processor. Add a transcript from a recording provider or paste the transcript for processing.";
}

app.post("/api/sermons/:sermonId/process", requireAuth, async (req, res) => {
  try {
    if (!(await hasPermission(req.user, "sermons.manage")))
      return res
        .status(403)
        .json({ error: "Permission required: sermons.manage" });
    const scope = scopeFor("sermons", req.user, "select");
    const [sermonRows] = await db().execute(
      `SELECT id, church_id, branch_id, title FROM sermons WHERE id = ? AND ${scope.sql} LIMIT 1`,
      [req.params.sermonId, ...scope.params],
    );
    const sermon = sermonRows[0];
    if (!sermon)
      return res
        .status(404)
        .json({ error: "Sermon not found or outside your access scope" });
    await assertWorkspaceEntity(req.user, sermon, "write");
    const jobType = String(req.body.job_type || "summary");
    if (!SERMON_JOB_TYPES.has(jobType) || jobType === "transcribe")
      return res
        .status(400)
        .json({
          error:
            "This local processor supports summary, outline, key points, and reference extraction",
        });
    let transcript;
    if (req.body.transcript_id) {
      const [rows] = await db().execute(
        "SELECT * FROM sermon_transcripts WHERE id = ? AND sermon_id = ? LIMIT 1",
        [req.body.transcript_id, sermon.id],
      );
      transcript = rows[0];
    } else {
      const [rows] = await db().execute(
        "SELECT * FROM sermon_transcripts WHERE sermon_id = ? AND status <> 'rejected' ORDER BY created_at DESC LIMIT 1",
        [sermon.id],
      );
      transcript = rows[0];
    }
    if (!transcript?.transcript_text)
      return res
        .status(400)
        .json({
          error: "Add or select a transcript before processing the sermon",
        });
    const jobId = newId();
    await db().execute(
      `INSERT INTO sermon_processing_jobs
        (id, sermon_id, transcript_id, church_id, branch_id, job_type, provider, status, input_json, requested_by)
       VALUES (?, ?, ?, ?, ?, ?, 'local', 'processing', ?, ?)`,
      [
        jobId,
        sermon.id,
        transcript.id,
        sermon.church_id,
        sermon.branch_id || null,
        jobType,
        JSON.stringify({
          transcript_id: transcript.id,
          processor: "local-rule-engine",
        }),
        req.user.id,
      ],
    );
    const content = localSermonProcessing(transcript.transcript_text, jobType);
    const outputId = newId();
    const outputType =
      jobType === "key_points"
        ? "key_points"
        : jobType === "reference_extract"
          ? "reference_candidates"
          : jobType;
    await db().execute(
      `INSERT INTO sermon_ai_outputs
        (id, sermon_id, transcript_id, job_id, church_id, branch_id, output_type, content, model_name, status, generated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'local-rule-engine', 'draft', ?)`,
      [
        outputId,
        sermon.id,
        transcript.id,
        jobId,
        sermon.church_id,
        sermon.branch_id || null,
        outputType,
        content,
        req.user.id,
      ],
    );
    await db().execute(
      "UPDATE sermon_processing_jobs SET status = 'completed', output_json = ?, completed_at = NOW() WHERE id = ?",
      [JSON.stringify({ output_id: outputId, output_type: outputType }), jobId],
    );
    await writeAuditLog(req, {
      action: "sermon.processed",
      entityType: "sermon_processing_jobs",
      entityId: jobId,
      churchId: sermon.church_id,
      metadata: {
        job_type: jobType,
        provider: "local",
        output_type: outputType,
      },
    });
    res
      .status(201)
      .json({
        data: {
          job: {
            id: jobId,
            status: "completed",
            job_type: jobType,
            provider: "local",
          },
          output: {
            id: outputId,
            output_type: outputType,
            content,
            status: "draft",
          },
        },
        error: null,
      });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

app.get("/api/public/churches/:slug/sermons", async (req, res) => {
  try {
    const [churchRows] = await db().execute(
      "SELECT id, name, slug FROM churches WHERE slug = ? LIMIT 1",
      [req.params.slug],
    );
    const church = churchRows[0];
    if (!church) return res.status(404).json({ error: "Church not found" });
    const params = [church.id];
    let branchClause = "";
    if (req.query.branch) {
      branchClause = " AND (s.branch_id IS NULL OR s.branch_id = ?)";
      params.push(req.query.branch);
    }
    const [sermonRows] = await db().execute(
      `SELECT s.id, s.church_id, s.branch_id, s.title, s.preacher, s.sermon_date, s.published_at FROM sermons s WHERE s.church_id = ? AND s.status = 'published'${branchClause} ORDER BY s.sermon_date DESC, s.created_at DESC LIMIT 20`,
      params,
    );
    if (!sermonRows.length) return res.json({ data: [], error: null });
    const ids = sermonRows.map((item) => item.id);
    const placeholders = ids.map(() => "?").join(", ");
    const [mediaRows] = await db().execute(
      `SELECT id, sermon_id, media_type, file_name, mime_type, storage_url, duration_seconds, file_size_bytes, published_at FROM sermon_media WHERE sermon_id IN (${placeholders}) AND publication_status = 'published' AND processing_status = 'ready' ORDER BY created_at DESC`,
      ids,
    );
    const [transcriptRows] = await db().execute(
      `SELECT id, sermon_id, media_id, transcript_text, language_code, approved_at FROM sermon_transcripts WHERE sermon_id IN (${placeholders}) AND status = 'approved' ORDER BY created_at DESC`,
      ids,
    );
    const mediaBySermon = new Map();
    const transcriptsBySermon = new Map();
    for (const item of mediaRows)
      mediaBySermon.set(item.sermon_id, [
        ...(mediaBySermon.get(item.sermon_id) || []),
        item,
      ]);
    for (const item of transcriptRows)
      transcriptsBySermon.set(item.sermon_id, [
        ...(transcriptsBySermon.get(item.sermon_id) || []),
        item,
      ]);
    res.json({
      data: sermonRows.map((item) => ({
        ...item,
        media: (mediaBySermon.get(item.id) || []).map((media) => ({
          ...media,
          storage_url: `/api/media/${media.id}`,
        })),
        transcripts: transcriptsBySermon.get(item.id) || [],
      })),
      error: null,
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// ── Shema Voice songs and hymns ────────────────────────────────────────────
// Songs are deliberately kept separate from Church Management tables. A Voice
// workspace can be personal or church-linked, while global public-domain songs
// remain readable without copying the full library into every tenant.
function voiceSongScope(req, alias = "s") {
  const workspace = req.user?.active_workspace;
  if (!workspace || workspace.type === "platform")
    throw Object.assign(new Error("Select a Shema Voice or church workspace"), { status: 403, code: "VOICE_WORKSPACE_REQUIRED" });
  if (workspace.type === "personal_voice")
    return { sql: `(${alias}.is_global = 1 OR ${alias}.personal_workspace_id = ?)`, params: [workspace.personal_workspace_id] };
  if (workspace.type === "organisation")
    return { sql: `(${alias}.is_global = 1 OR ${alias}.organisation_id = ? OR ${alias}.church_id IN (SELECT id FROM churches WHERE org_id = ?))`, params: [workspace.organisation_id, workspace.organisation_id] };
  if (workspace.church_id)
    return { sql: `(${alias}.is_global = 1 OR ${alias}.church_id = ?)`, params: [workspace.church_id] };
  throw Object.assign(new Error("The active Voice workspace has no tenant scope"), { status: 403, code: "VOICE_WORKSPACE_REQUIRED" });
}

async function requireVoiceSongsAccess(req, mode = "read") {
  const workspace = voiceSongScope(req);
  if (mode !== "read" && req.user.workspace_read_only)
    throw Object.assign(new Error("The selected workspace is read-only"), { status: 403, code: "WORKSPACE_READ_ONLY" });
  if (!(await hasPermission(req.user, "bible.operator")))
    throw Object.assign(new Error("Permission required: bible.operator"), { status: 403, code: "PERMISSION_REQUIRED" });
  return workspace;
}

function voiceSongOwner(req) {
  const workspace = req.user.active_workspace;
  if (workspace.type === "personal_voice")
    return { personal_workspace_id: workspace.personal_workspace_id, church_id: null, organisation_id: null };
  if (workspace.type === "organisation")
    return { personal_workspace_id: null, church_id: null, organisation_id: workspace.organisation_id };
  if (workspace.type === "church" || workspace.type === "branch")
    return { personal_workspace_id: null, church_id: workspace.church_id, organisation_id: null };
  throw Object.assign(new Error("Select an organisation, church or personal Voice workspace before creating a song"), { status: 400, code: "VOICE_SONG_OWNER_REQUIRED" });
}

function voiceThemeScope(req, alias = "t") {
  const workspace = req.user?.active_workspace;
  if (!workspace || workspace.type === "platform")
    throw Object.assign(new Error("Select a Shema Voice or church workspace"), { status: 403, code: "VOICE_WORKSPACE_REQUIRED" });
  if (workspace.type === "personal_voice")
    return { sql: `(${alias}.is_global = 1 OR ${alias}.personal_workspace_id = ?)`, params: [workspace.personal_workspace_id] };
  if (workspace.type === "organisation")
    return { sql: `(${alias}.is_global = 1 OR ${alias}.organisation_id = ? OR ${alias}.church_id IN (SELECT id FROM churches WHERE org_id = ?))`, params: [workspace.organisation_id, workspace.organisation_id] };
  if (workspace.church_id)
    return { sql: `(${alias}.is_global = 1 OR ${alias}.church_id = ?)`, params: [workspace.church_id] };
  throw Object.assign(new Error("The active Voice workspace has no tenant scope"), { status: 403, code: "VOICE_WORKSPACE_REQUIRED" });
}

function voiceThemeOwner(req) {
  const workspace = req.user?.active_workspace;
  if (workspace?.type === "personal_voice") return { personal_workspace_id: workspace.personal_workspace_id, church_id: null, organisation_id: null };
  if (workspace?.type === "organisation") return { personal_workspace_id: null, church_id: null, organisation_id: workspace.organisation_id };
  if (workspace?.type === "church" || workspace?.type === "branch") return { personal_workspace_id: null, church_id: workspace.church_id, organisation_id: null };
  throw Object.assign(new Error("Select an organisation, church or personal Voice workspace before managing themes"), { status: 400, code: "VOICE_THEME_OWNER_REQUIRED" });
}

const VOICE_THEME_DEFAULTS = {
  background_color: "#0D1B2A",
  text_color: "#F5EAD6",
  accent_color: "#83D3E7",
  font_family: "system-ui",
  font_size: "3",
  text_alignment: "center",
  reference_position: "top",
  background_url: null,
  overlay_color: "#00000044",
  safe_margin: "8vw",
};

function themeColor(value, fallback) {
  const candidate = String(value ?? "").trim();
  return /^#[0-9a-f]{3,8}$/i.test(candidate) ? candidate : fallback;
}

function normalizeVoiceThemeInput(input = {}, fallback = VOICE_THEME_DEFAULTS) {
  const name = String(input.name || "").trim().slice(0, 255);
  if (!name) throw Object.assign(new Error("Theme name is required"), { status: 400, code: "THEME_NAME_REQUIRED" });
  const fontFamily = String(input.font_family ?? fallback.font_family).trim().slice(0, 128);
  const safeMargin = String(input.safe_margin ?? fallback.safe_margin).trim();
  return {
    name,
    description: String(input.description ?? "").trim().slice(0, 2000) || null,
    background_color: themeColor(input.background_color, fallback.background_color),
    text_color: themeColor(input.text_color, fallback.text_color),
    accent_color: themeColor(input.accent_color, fallback.accent_color),
    font_family: /^[a-z0-9 ,.'-]+$/i.test(fontFamily) ? fontFamily : fallback.font_family,
    font_size: String(Math.min(6, Math.max(1, Number(input.font_size ?? fallback.font_size) || 3))),
    text_alignment: ["left", "center", "right"].includes(String(input.text_alignment)) ? String(input.text_alignment) : fallback.text_alignment,
    reference_position: ["top", "bottom", "hidden"].includes(String(input.reference_position)) ? String(input.reference_position) : fallback.reference_position,
    background_url: /^https?:\/\//i.test(String(input.background_url || "").trim()) ? String(input.background_url).trim().slice(0, 2000) : null,
    overlay_color: themeColor(input.overlay_color, fallback.overlay_color),
    safe_margin: /^(?:0|[1-9]\d?)(?:px|vw|vh|%)$/.test(safeMargin) ? safeMargin : fallback.safe_margin,
  };
}

function normalizeVoiceTheme(row) {
  if (!row) return null;
  return { ...row, is_global: Boolean(row.is_global), is_default: Boolean(row.is_default) };
}

async function voiceThemeById(req, themeId, { writable = false } = {}) {
  const scope = voiceThemeScope(req, "t");
  const [rows] = await db().execute(`SELECT t.* FROM voice_presentation_themes t WHERE t.id = ? AND t.status = 'active' AND ${scope.sql} LIMIT 1`, [themeId, ...scope.params]);
  const theme = normalizeVoiceTheme(rows[0]);
  if (!theme) throw Object.assign(new Error("Presentation theme not found"), { status: 404, code: "THEME_NOT_FOUND" });
  if (writable && theme.is_global) throw Object.assign(new Error("Built-in themes are read-only; duplicate one to customise it"), { status: 403, code: "GLOBAL_THEME_READ_ONLY" });
  return theme;
}

function jsonColumn(value, fallback = null) {
  if (value === undefined || value === null || value === "") return fallback;
  return typeof value === "string" ? value : JSON.stringify(value);
}

function parseJsonColumn(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); } catch { return fallback; }
}

function normalizeVoiceSection(section, index) {
  const lyrics = String(section?.lyrics ?? "").trim();
  const label = String(section?.label || section?.name || `Verse ${index + 1}`).trim();
  const type = String(section?.section_type || section?.type || label.split(/\s+/)[0] || "verse").toLowerCase();
  return { id: section?.id || newId(), label: label || `Verse ${index + 1}`, section_type: type, lyrics, sort_order: index };
}

function normalizeVoiceSongInput(input = {}) {
  const title = String(input.title || input.name || "").trim();
  if (!title) throw Object.assign(new Error("Song title is required"), { status: 400, code: "SONG_TITLE_REQUIRED" });
  const rawSections = Array.isArray(input.sections) ? input.sections : [];
  const sections = (rawSections.length ? rawSections : [{ label: "Verse 1", lyrics: input.lyrics || "" }]).map(normalizeVoiceSection);
  if (!sections.some(section => section.lyrics))
    throw Object.assign(new Error(`Lyrics are required for “${title}”`), { status: 400, code: "SONG_LYRICS_REQUIRED" });
  return {
    title,
    alternative_title: String(input.alternative_title || input.alternativeTitle || "").trim() || null,
    first_line: String(input.first_line || input.firstLine || sections.find(section => section.lyrics)?.lyrics.split(/\r?\n/)[0] || "").trim() || null,
    artist: String(input.artist || input.author || input.composer || "").trim() || null,
    tune_name: String(input.tune_name || input.tuneName || input.tune || "").trim() || null,
    hymn_number: String(input.hymn_number || input.hymnNumber || "").trim() || null,
    song_type: String(input.song_type || input.category || "song").trim().toLowerCase() || "song",
    language_code: String(input.language_code || input.language || "en").trim() || "en",
    musical_key: String(input.musical_key || input.musicalKey || "").trim() || null,
    bpm: input.bpm === "" || input.bpm === null || input.bpm === undefined ? null : Number(input.bpm),
    tags_json: jsonColumn(input.tags_json ?? input.tags, null),
    copyright_info: String(input.copyright_info || input.copyright || "").trim() || null,
    copyright_owner: String(input.copyright_owner || input.copyrightOwner || "").trim() || null,
    copyright_notice: String(input.copyright_notice || input.copyrightNotice || "").trim() || null,
    licence_info: String(input.licence_info || input.licence || input.license || "").trim() || null,
    ccli_song_number: String(input.ccli_song_number || input.ccliSongNumber || "").trim() || null,
    rights_status: ["public_domain", "licensed", "user_supplied", "unknown"].includes(String(input.rights_status || input.rightsStatus || "unknown").trim().toLowerCase()) ? String(input.rights_status || input.rightsStatus || "unknown").trim().toLowerCase() : "unknown",
    source_attribution: String(input.source_attribution || input.source || "").trim() || null,
    presentation_preferences: jsonColumn(input.presentation_preferences ?? input.presentationPreferences, null),
    sections,
    sequence: Array.isArray(input.sequence) ? input.sequence : null,
  };
}

async function fetchVoiceSong(req, songId) {
  const scope = voiceSongScope(req, "s");
  const [rows] = await db().execute(
    `SELECT s.*, EXISTS (SELECT 1 FROM voice_song_favourites f WHERE f.song_id = s.id AND f.user_id = ?) AS is_favourite
       FROM voice_songs s WHERE s.id = ? AND s.status <> 'deleted' AND ${scope.sql} LIMIT 1`,
    [req.user.id, songId, ...scope.params],
  );
  const song = rows[0];
  if (!song) return null;
  const [sections] = await db().execute(
    "SELECT id, song_id, section_type, label, lyrics, sort_order FROM voice_song_sections WHERE song_id = ? ORDER BY sort_order, created_at",
    [song.id],
  );
  const [collections] = await db().execute(
    `SELECT c.id, c.name, ci.hymn_number FROM voice_song_collections c JOIN voice_song_collection_items ci ON ci.collection_id = c.id WHERE ci.song_id = ? AND c.status = 'active' ORDER BY c.name`,
    [song.id],
  );
  const [sequence] = await db().execute(
    "SELECT id, song_id, section_id, sequence_index, repeat_number FROM voice_song_sequences WHERE song_id = ? ORDER BY sequence_index",
    [song.id],
  );
  return normalizeRow({ ...song, sections, sequence, collections, is_favourite: Boolean(song.is_favourite) });
}

async function insertVoiceSong(connection, req, input, owner = voiceSongOwner(req)) {
  const song = normalizeVoiceSongInput(input);
  const songId = input.id || newId();
  await connection.execute(
    `INSERT INTO voice_songs (id, personal_workspace_id, church_id, organisation_id, created_by, title, alternative_title, first_line, artist, tune_name, hymn_number, song_type, language_code, musical_key, bpm, tags_json, copyright_info, copyright_owner, copyright_notice, licence_info, ccli_song_number, rights_status, source_attribution, presentation_preferences)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [songId, owner.personal_workspace_id, owner.church_id, owner.organisation_id, req.user.id, song.title, song.alternative_title, song.first_line, song.artist, song.tune_name, song.hymn_number, song.song_type, song.language_code, song.musical_key, Number.isFinite(song.bpm) ? song.bpm : null, song.tags_json, song.copyright_info, song.copyright_owner, song.copyright_notice, song.licence_info, song.ccli_song_number, song.rights_status, song.source_attribution, song.presentation_preferences],
  );
  const sectionIds = [];
  for (const [index, section] of song.sections.entries()) {
    const sectionId = section.id || newId();
    sectionIds.push(sectionId);
    await connection.execute(
      "INSERT INTO voice_song_sections (id, song_id, section_type, label, lyrics, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
      [sectionId, songId, section.section_type, section.label, section.lyrics, index],
    );
  }
  const sequence = song.sequence?.length
    ? song.sequence.map((item, index) => ({ sectionId: item.section_id || item.sectionId || sectionIds[item.sectionIndex ?? index] || sectionIds[0], repeatNumber: Number(item.repeat_number || item.repeatNumber || 1), index }))
    : sectionIds.map((sectionId, index) => ({ sectionId, repeatNumber: 1, index }));
  for (const item of sequence)
    await connection.execute(
      "INSERT INTO voice_song_sequences (id, song_id, section_id, sequence_index, repeat_number) VALUES (?, ?, ?, ?, ?)",
      [newId(), songId, item.sectionId, item.index, item.repeatNumber],
    );
  return songId;
}

function voiceSongFilterParts(req, query, scope) {
  const clauses = ["s.status <> 'deleted'", scope.sql];
  const params = [...scope.params];
  const search = String(query.search || "").trim();
  if (search) {
    const like = `%${search}%`;
    clauses.push("(s.title LIKE ? OR s.alternative_title LIKE ? OR s.first_line LIKE ? OR s.artist LIKE ? OR s.tune_name LIKE ? OR s.hymn_number LIKE ? OR s.language_code LIKE ? OR s.song_type LIKE ? OR EXISTS (SELECT 1 FROM voice_song_sections sx WHERE sx.song_id = s.id AND sx.lyrics LIKE ?))");
    params.push(like, like, like, like, like, like, like, like, like);
  }
  if (query.type) { clauses.push("s.song_type = ?"); params.push(String(query.type)); }
  if (query.language) { clauses.push("s.language_code = ?"); params.push(String(query.language)); }
  if (query.favourite === "true") { clauses.push("EXISTS (SELECT 1 FROM voice_song_favourites ff WHERE ff.song_id = s.id AND ff.user_id = ?)"); params.push(req.user.id); }
  if (query.collection_id) { clauses.push("EXISTS (SELECT 1 FROM voice_song_collection_items fc WHERE fc.song_id = s.id AND fc.collection_id = ?)"); params.push(String(query.collection_id)); }
  if (query.hymnal_id) { clauses.push("EXISTS (SELECT 1 FROM voice_song_collection_items fh WHERE fh.song_id = s.id AND fh.collection_id = ?)"); params.push(String(query.hymnal_id)); }
  return { sql: clauses.join(" AND "), params };
}

app.get("/api/voice/songs", requireAuth, async (req, res) => {
  try {
    const scope = await requireVoiceSongsAccess(req, "read");
    const pageSize = Math.max(1, Math.min(100, Number(req.query.page_size || 20)));
    const page = Math.max(1, Number(req.query.page || 1));
    const offset = (page - 1) * pageSize;
    const filtered = voiceSongFilterParts(req, req.query, scope);
    const [countRows] = await db().execute(`SELECT COUNT(*) AS total FROM voice_songs s WHERE ${filtered.sql}`, filtered.params);
    const [rows] = await db().execute(
      `SELECT s.*, EXISTS (SELECT 1 FROM voice_song_favourites f WHERE f.song_id = s.id AND f.user_id = ?) AS is_favourite,
              (SELECT GROUP_CONCAT(DISTINCT c.name ORDER BY c.name SEPARATOR ', ') FROM voice_song_collection_items ci JOIN voice_song_collections c ON c.id = ci.collection_id WHERE ci.song_id = s.id AND c.status = 'active') AS collection_names
         FROM voice_songs s WHERE ${filtered.sql} ORDER BY s.is_global DESC, s.title ASC LIMIT ? OFFSET ?`,
      [req.user.id, ...filtered.params, pageSize, offset],
    );
    const ids = rows.map(row => row.id);
    let sections = [];
    if (ids.length) {
      const placeholders = ids.map(() => "?").join(", ");
      [sections] = await db().execute(`SELECT id, song_id, section_type, label, lyrics, sort_order FROM voice_song_sections WHERE song_id IN (${placeholders}) ORDER BY song_id, sort_order, created_at`, ids);
    }
    const sectionMap = new Map();
    for (const section of sections) sectionMap.set(section.song_id, [...(sectionMap.get(section.song_id) || []), section]);
    let sequences = [];
    if (ids.length) {
      const placeholders = ids.map(() => "?").join(", ");
      [sequences] = await db().execute(`SELECT id, song_id, section_id, sequence_index, repeat_number FROM voice_song_sequences WHERE song_id IN (${placeholders}) ORDER BY song_id, sequence_index`, ids);
    }
    const sequenceMap = new Map();
    for (const item of sequences) sequenceMap.set(item.song_id, [...(sequenceMap.get(item.song_id) || []), item]);
    const [statsRows] = await db().execute(`SELECT COUNT(*) AS total, SUM(song_type = 'hymn') AS hymns FROM voice_songs s WHERE ${filtered.sql}`, filtered.params);
    const collectionWorkspace = req.user.active_workspace;
    const collectionScope = collectionWorkspace.type === "personal_voice"
      ? "c.personal_workspace_id = ?"
      : collectionWorkspace.type === "organisation"
        ? "(c.organisation_id = ? OR c.church_id IN (SELECT id FROM churches WHERE org_id = ?))"
        : "c.church_id = ?";
    const collectionParams = collectionWorkspace.type === "personal_voice"
      ? [collectionWorkspace.personal_workspace_id]
      : collectionWorkspace.type === "organisation"
        ? [collectionWorkspace.organisation_id, collectionWorkspace.organisation_id]
        : [collectionWorkspace.church_id];
    const [collectionRows] = await db().execute(`SELECT COUNT(*) AS total FROM voice_song_collections c WHERE c.status = 'active' AND (c.is_global = 1 OR ${collectionScope})`, collectionParams);
    res.json({ data: rows.map(row => normalizeRow({ ...row, sections: sectionMap.get(row.id) || [], sequence: sequenceMap.get(row.id) || [], is_global: Boolean(row.is_global), is_favourite: Boolean(row.is_favourite) })), page, page_size: pageSize, total: Number(countRows[0]?.total || 0), stats: { total: Number(statsRows[0]?.total || 0), hymns: Number(statsRows[0]?.hymns || 0), collections: Number(collectionRows[0]?.total || 0) }, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.get("/api/voice/songs/:songId", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "read");
    const song = await fetchVoiceSong(req, req.params.songId);
    if (!song) return res.status(404).json({ error: "Song not found" });
    res.json({ data: song, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/songs", requireAuth, async (req, res) => {
  let connection;
  try {
    await requireVoiceSongsAccess(req, "write");
    const owner = voiceSongOwner(req);
    connection = await db().getConnection();
    await connection.beginTransaction();
    const id = await insertVoiceSong(connection, req, req.body, owner);
    await connection.commit();
    res.status(201).json({ data: await fetchVoiceSong(req, id), error: null });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    res.status(error.status || 400).json({ error: error.message, code: error.code });
  } finally { connection?.release(); }
});

app.put("/api/voice/songs/:songId", requireAuth, async (req, res) => {
  let connection;
  try {
    await requireVoiceSongsAccess(req, "write");
    const scope = voiceSongScope(req, "s");
    const [existingRows] = await db().execute(`SELECT s.id, s.is_global FROM voice_songs s WHERE s.id = ? AND ${scope.sql} LIMIT 1`, [req.params.songId, ...scope.params]);
    if (!existingRows[0]) return res.status(404).json({ error: "Song not found" });
    if (existingRows[0].is_global) return res.status(403).json({ error: "Global songs are read-only" });
    const song = normalizeVoiceSongInput(req.body);
    connection = await db().getConnection();
    await connection.beginTransaction();
    await connection.execute(`UPDATE voice_songs SET title = ?, alternative_title = ?, first_line = ?, artist = ?, tune_name = ?, hymn_number = ?, song_type = ?, language_code = ?, musical_key = ?, bpm = ?, tags_json = ?, copyright_info = ?, copyright_owner = ?, copyright_notice = ?, licence_info = ?, ccli_song_number = ?, rights_status = ?, source_attribution = ?, presentation_preferences = ? WHERE id = ?`, [song.title, song.alternative_title, song.first_line, song.artist, song.tune_name, song.hymn_number, song.song_type, song.language_code, song.musical_key, Number.isFinite(song.bpm) ? song.bpm : null, song.tags_json, song.copyright_info, song.copyright_owner, song.copyright_notice, song.licence_info, song.ccli_song_number, song.rights_status, song.source_attribution, song.presentation_preferences, req.params.songId]);
    await connection.execute("DELETE FROM voice_song_sections WHERE song_id = ?", [req.params.songId]);
    await connection.execute("DELETE FROM voice_song_sequences WHERE song_id = ?", [req.params.songId]);
    const sectionIds = [];
    for (const [index, section] of song.sections.entries()) {
      const sectionId = newId(); sectionIds.push(sectionId);
      await connection.execute("INSERT INTO voice_song_sections (id, song_id, section_type, label, lyrics, sort_order) VALUES (?, ?, ?, ?, ?, ?)", [sectionId, req.params.songId, section.section_type, section.label, section.lyrics, index]);
    }
    const sequence = song.sequence?.length
      ? song.sequence.map((item, index) => ({ sectionId: item.section_id || item.sectionId || sectionIds[item.sectionIndex ?? index] || sectionIds[0], repeatNumber: Number(item.repeat_number || item.repeatNumber || 1), index }))
      : sectionIds.map((sectionId, index) => ({ sectionId, repeatNumber: 1, index }));
    for (const item of sequence) await connection.execute("INSERT INTO voice_song_sequences (id, song_id, section_id, sequence_index, repeat_number) VALUES (?, ?, ?, ?, ?)", [newId(), req.params.songId, item.sectionId, item.index, item.repeatNumber]);
    await connection.commit();
    res.json({ data: await fetchVoiceSong(req, req.params.songId), error: null });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    res.status(error.status || 400).json({ error: error.message, code: error.code });
  } finally { connection?.release(); }
});

app.delete("/api/voice/songs/:songId", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const scope = voiceSongScope(req, "voice_songs");
    const [result] = await db().execute(`UPDATE voice_songs SET status = 'archived' WHERE id = ? AND voice_songs.is_global = 0 AND ${scope.sql}`, [req.params.songId, ...scope.params]);
    if (!result.affectedRows) return res.status(404).json({ error: "Song not found or cannot be archived" });
    res.json({ data: { id: req.params.songId, status: "archived" }, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/songs/:songId/favourite", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "read");
    const song = await fetchVoiceSong(req, req.params.songId);
    if (!song) return res.status(404).json({ error: "Song not found" });
    if (song.is_favourite) await db().execute("DELETE FROM voice_song_favourites WHERE user_id = ? AND song_id = ?", [req.user.id, song.id]);
    else await db().execute("INSERT IGNORE INTO voice_song_favourites (user_id, song_id) VALUES (?, ?)", [req.user.id, song.id]);
    res.json({ data: { is_favourite: !song.is_favourite }, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/songs/import", requireAuth, async (req, res) => {
  let connection;
  try {
    await requireVoiceSongsAccess(req, "write");
    const owner = voiceSongOwner(req);
    const records = Array.isArray(req.body.records) ? req.body.records.slice(0, 500) : [];
    if (!records.length) return res.status(400).json({ error: "No song records were supplied" });
    const strategy = String(req.body.duplicate_strategy || "skip");
    connection = await db().getConnection();
    await connection.beginTransaction();
    let destinationCollectionId = String(req.body.collection_id || "").trim() || null;
    const newCollectionName = String(req.body.collection_name || "").trim();
    if (destinationCollectionId) {
      const collectionScope = owner.personal_workspace_id ? "personal_workspace_id = ?" : owner.organisation_id ? "organisation_id = ?" : "church_id = ?";
      const collectionValue = owner.personal_workspace_id || owner.organisation_id || owner.church_id;
      const [collectionRows] = await connection.execute(`SELECT id, is_global FROM voice_song_collections WHERE id = ? AND status = 'active' AND ${collectionScope} LIMIT 1`, [destinationCollectionId, collectionValue]);
      if (!collectionRows[0]) return res.status(400).json({ error: "The selected collection is not available in this workspace" });
    } else if (newCollectionName) {
      destinationCollectionId = newId();
      await connection.execute("INSERT INTO voice_song_collections (id, personal_workspace_id, church_id, organisation_id, created_by, name, collection_type, language_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [destinationCollectionId, owner.personal_workspace_id, owner.church_id, owner.organisation_id, req.user.id, newCollectionName, String(req.body.collection_type || "collection"), String(req.body.language_code || "en")]);
    }
    let imported = 0, duplicates = 0, invalid = 0;
    const errors = [];
    for (const [index, input] of records.entries()) {
      try {
        const normalized = normalizeVoiceSongInput(input);
        const duplicateScope = owner.personal_workspace_id ? "personal_workspace_id = ?" : owner.organisation_id ? "organisation_id = ?" : "church_id = ?";
        const duplicateValue = owner.personal_workspace_id || owner.organisation_id || owner.church_id;
        const [duplicateRows] = await connection.execute(`SELECT id FROM voice_songs WHERE ${duplicateScope} AND LOWER(title) = LOWER(?) AND status <> 'deleted' LIMIT 1`, [duplicateValue, normalized.title]);
        if (duplicateRows[0]) {
          duplicates += 1;
          if (["skip", "review"].includes(strategy)) continue;
          if (strategy === "replace") {
            await connection.execute("DELETE FROM voice_songs WHERE id = ?", [duplicateRows[0].id]);
          }
        }
        const songId = await insertVoiceSong(connection, req, normalized, owner);
        if (destinationCollectionId) await connection.execute("INSERT IGNORE INTO voice_song_collection_items (collection_id, song_id, hymn_number) VALUES (?, ?, ?)", [destinationCollectionId, songId, normalized.hymn_number]);
        imported += 1;
      } catch (error) { invalid += 1; errors.push({ row: index + 1, message: error.message }); }
    }
    await connection.execute(`INSERT INTO voice_song_imports (id, personal_workspace_id, church_id, organisation_id, created_by, file_name, format, total_records, imported_records, duplicate_records, invalid_records, details_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [newId(), owner.personal_workspace_id, owner.church_id, owner.organisation_id, req.user.id, String(req.body.file_name || "import").slice(0, 255), String(req.body.format || "json").slice(0, 32), records.length, imported, duplicates, invalid, JSON.stringify({ errors, duplicate_strategy: strategy })]);
    await connection.commit();
    res.status(201).json({ data: { total: records.length, imported, duplicates, invalid, errors }, error: null });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    res.status(error.status || 400).json({ error: error.message, code: error.code });
  } finally { connection?.release(); }
});

app.get("/api/voice/collections", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "read");
    const workspace = req.user.active_workspace;
    const scope = workspace.type === "personal_voice"
      ? "(c.is_global = 1 OR c.personal_workspace_id = ?)"
      : workspace.type === "organisation"
        ? "(c.is_global = 1 OR c.organisation_id = ? OR c.church_id IN (SELECT id FROM churches WHERE org_id = ?))"
        : "(c.is_global = 1 OR c.church_id = ?)";
    const value = workspace.type === "personal_voice"
      ? [workspace.personal_workspace_id]
      : workspace.type === "organisation"
        ? [workspace.organisation_id, workspace.organisation_id]
        : [workspace.church_id];
    const [rows] = await db().execute(`SELECT c.*, COUNT(ci.song_id) AS song_count FROM voice_song_collections c LEFT JOIN voice_song_collection_items ci ON ci.collection_id = c.id WHERE c.status = 'active' AND ${scope} GROUP BY c.id ORDER BY c.is_global DESC, c.name`, value);
    res.json({ data: rows.map(row => ({ ...row, is_global: Boolean(row.is_global) })), error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/collections", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const owner = voiceSongOwner(req);
    const name = String(req.body.name || "").trim();
    if (!name) return res.status(400).json({ error: "Collection name is required" });
    const id = newId();
    await db().execute("INSERT INTO voice_song_collections (id, personal_workspace_id, church_id, organisation_id, created_by, name, collection_type, description, language_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", [id, owner.personal_workspace_id, owner.church_id, owner.organisation_id, req.user.id, name, String(req.body.collection_type || "collection"), String(req.body.description || "").trim() || null, String(req.body.language_code || "en")]);
    const [rows] = await db().execute("SELECT * FROM voice_song_collections WHERE id = ?", [id]);
    res.status(201).json({ data: rows[0], error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

// Hymnals are managed collections.  The song remains a single canonical
// record; numbering belongs to the collection membership, never to the global
// song itself.
function voiceHymnalCollectionScope(req, alias = "c") {
  const workspace = req.user.active_workspace;
  if (workspace.type === "personal_voice") return { sql: `(${alias}.is_global = 1 OR ${alias}.personal_workspace_id = ?)`, params: [workspace.personal_workspace_id] };
  if (workspace.type === "organisation") return { sql: `(${alias}.is_global = 1 OR ${alias}.organisation_id = ? OR ${alias}.church_id IN (SELECT id FROM churches WHERE org_id = ?))`, params: [workspace.organisation_id, workspace.organisation_id] };
  return { sql: `(${alias}.is_global = 1 OR ${alias}.church_id = ?)`, params: [workspace.church_id] };
}

async function getEditableHymnal(req, hymnalId) {
  const scope = voiceHymnalCollectionScope(req, "c");
  const [rows] = await db().execute(`SELECT c.* FROM voice_song_collections c WHERE c.id = ? AND c.collection_type = 'hymnal' AND c.status = 'active' AND c.is_global = 0 AND ${scope.sql} LIMIT 1`, [hymnalId, ...scope.params]);
  return rows[0] || null;
}

app.get("/api/voice/hymnals", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "read");
    const scope = voiceHymnalCollectionScope(req, "c");
    const search = String(req.query.search || "").trim();
    const params = [...scope.params];
    let searchSql = "";
    if (search) { searchSql = " AND (c.name LIKE ? OR c.description LIKE ? OR c.language_code LIKE ?)"; const like = `%${search}%`; params.push(like, like, like); }
    const [rows] = await db().execute(`SELECT c.*, COUNT(ci.song_id) AS song_count FROM voice_song_collections c LEFT JOIN voice_song_collection_items ci ON ci.collection_id = c.id WHERE c.collection_type = 'hymnal' AND c.status = 'active' AND ${scope.sql}${searchSql} GROUP BY c.id ORDER BY c.is_global DESC, c.name ASC`, params);
    res.json({ data: rows.map(row => ({ ...row, is_global: Boolean(row.is_global), song_count: Number(row.song_count || 0) })), error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/hymnals", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const owner = voiceSongOwner(req);
    const name = String(req.body.name || "").trim();
    if (!name) return res.status(400).json({ error: "Hymnal name is required", code: "HYMNAL_NAME_REQUIRED" });
    const id = newId();
    await db().execute("INSERT INTO voice_song_collections (id, personal_workspace_id, church_id, organisation_id, created_by, name, collection_type, description, language_code) VALUES (?, ?, ?, ?, ?, ?, 'hymnal', ?, ?)", [id, owner.personal_workspace_id, owner.church_id, owner.organisation_id, req.user.id, name, String(req.body.description || "").trim() || null, String(req.body.language_code || "en").trim() || "en"]);
    const [rows] = await db().execute("SELECT *, 0 AS song_count FROM voice_song_collections WHERE id = ?", [id]);
    res.status(201).json({ data: rows[0], error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.get("/api/voice/hymnals/:hymnalId", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "read");
    const scope = voiceHymnalCollectionScope(req, "c");
    const [rows] = await db().execute(`SELECT c.*, COUNT(ci.song_id) AS song_count FROM voice_song_collections c LEFT JOIN voice_song_collection_items ci ON ci.collection_id = c.id WHERE c.id = ? AND c.collection_type = 'hymnal' AND c.status = 'active' AND ${scope.sql} GROUP BY c.id LIMIT 1`, [req.params.hymnalId, ...scope.params]);
    if (!rows[0]) return res.status(404).json({ error: "Hymnal not found", code: "HYMNAL_NOT_FOUND" });
    const [members] = await db().execute(`SELECT s.*, ci.hymn_number AS collection_hymn_number FROM voice_song_collection_items ci JOIN voice_songs s ON s.id = ci.song_id WHERE ci.collection_id = ? AND s.status <> 'deleted' ORDER BY CASE WHEN ci.hymn_number REGEXP '^[0-9]+$' THEN 0 ELSE 1 END, CAST(NULLIF(ci.hymn_number, '') AS UNSIGNED), s.title`, [req.params.hymnalId]);
    res.json({ data: { ...rows[0], is_global: Boolean(rows[0].is_global), song_count: Number(rows[0].song_count || 0), songs: members.map(song => normalizeRow({ ...song, is_global: Boolean(song.is_global) })) }, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.put("/api/voice/hymnals/:hymnalId", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const hymnal = await getEditableHymnal(req, req.params.hymnalId);
    if (!hymnal) return res.status(404).json({ error: "Hymnal not found or read-only", code: "HYMNAL_NOT_EDITABLE" });
    const name = String(req.body.name ?? hymnal.name).trim();
    if (!name) return res.status(400).json({ error: "Hymnal name is required", code: "HYMNAL_NAME_REQUIRED" });
    await db().execute("UPDATE voice_song_collections SET name = ?, description = ?, language_code = ? WHERE id = ?", [name, String(req.body.description ?? hymnal.description ?? "").trim() || null, String(req.body.language_code ?? hymnal.language_code ?? "en").trim() || "en", hymnal.id]);
    const [rows] = await db().execute("SELECT * FROM voice_song_collections WHERE id = ?", [hymnal.id]);
    res.json({ data: rows[0], error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.delete("/api/voice/hymnals/:hymnalId", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const hymnal = await getEditableHymnal(req, req.params.hymnalId);
    if (!hymnal) return res.status(404).json({ error: "Hymnal not found or read-only", code: "HYMNAL_NOT_EDITABLE" });
    await db().execute("UPDATE voice_song_collections SET status = 'archived' WHERE id = ?", [hymnal.id]);
    res.json({ data: { id: hymnal.id, status: "archived" }, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/hymnals/:hymnalId/members", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const hymnal = await getEditableHymnal(req, req.params.hymnalId);
    if (!hymnal) return res.status(404).json({ error: "Hymnal not found or read-only", code: "HYMNAL_NOT_EDITABLE" });
    const songId = String(req.body.song_id || req.body.songId || "").trim();
    const number = String(req.body.hymn_number ?? req.body.hymnNumber ?? "").trim();
    if (!songId || !number) return res.status(400).json({ error: "A song and collection hymn number are required", code: "HYMNAL_MEMBER_REQUIRED" });
    const song = await fetchVoiceSong(req, songId);
    if (!song) return res.status(404).json({ error: "Song not found or unavailable", code: "SONG_NOT_FOUND" });
    const [duplicate] = await db().execute("SELECT song_id FROM voice_song_collection_items WHERE collection_id = ? AND hymn_number = ? AND song_id <> ? LIMIT 1", [hymnal.id, number, songId]);
    if (duplicate[0]) return res.status(409).json({ error: `Hymn number ${number} is already used in this hymnal`, code: "DUPLICATE_HYMN_NUMBER" });
    await db().execute("INSERT INTO voice_song_collection_items (collection_id, song_id, hymn_number) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE hymn_number = VALUES(hymn_number)", [hymnal.id, songId, number]);
    res.status(201).json({ data: { collection_id: hymnal.id, song_id: songId, hymn_number: number }, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.put("/api/voice/hymnals/:hymnalId/members/:songId", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const hymnal = await getEditableHymnal(req, req.params.hymnalId);
    if (!hymnal) return res.status(404).json({ error: "Hymnal not found or read-only", code: "HYMNAL_NOT_EDITABLE" });
    const number = String(req.body.hymn_number ?? req.body.hymnNumber ?? "").trim();
    if (!number) return res.status(400).json({ error: "Collection hymn number is required", code: "HYMNAL_NUMBER_REQUIRED" });
    const [duplicate] = await db().execute("SELECT song_id FROM voice_song_collection_items WHERE collection_id = ? AND hymn_number = ? AND song_id <> ? LIMIT 1", [hymnal.id, number, req.params.songId]);
    if (duplicate[0]) return res.status(409).json({ error: `Hymn number ${number} is already used in this hymnal`, code: "DUPLICATE_HYMN_NUMBER" });
    const [result] = await db().execute("UPDATE voice_song_collection_items SET hymn_number = ? WHERE collection_id = ? AND song_id = ?", [number, hymnal.id, req.params.songId]);
    if (!result.affectedRows) return res.status(404).json({ error: "Hymnal member not found", code: "HYMNAL_MEMBER_NOT_FOUND" });
    res.json({ data: { collection_id: hymnal.id, song_id: req.params.songId, hymn_number: number }, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.delete("/api/voice/hymnals/:hymnalId/members/:songId", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const hymnal = await getEditableHymnal(req, req.params.hymnalId);
    if (!hymnal) return res.status(404).json({ error: "Hymnal not found or read-only", code: "HYMNAL_NOT_EDITABLE" });
    await db().execute("DELETE FROM voice_song_collection_items WHERE collection_id = ? AND song_id = ?", [hymnal.id, req.params.songId]);
    res.json({ data: { collection_id: hymnal.id, song_id: req.params.songId }, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

// ── Shema Voice service planner and presentation workflow ──────────────────
const VOICE_SERVICE_TYPES = new Set(["worship", "study", "communion", "prayer", "youth", "special", "other"]);
const VOICE_SERVICE_STATUSES = new Set(["draft", "scheduled", "ready", "in_progress", "completed", "cancelled", "missed"]);
const VOICE_ITEM_TYPES = new Set(["song", "hymn", "song_set", "scripture", "sermon", "prayer", "announcement", "image", "video", "audio", "slide", "countdown", "giving", "instruction", "media"]);
function voiceServiceScope(req, alias = "s") {
  const workspace = req.user?.active_workspace;
  if (!workspace || workspace.type === "platform") throw Object.assign(new Error("Select a Shema Voice or church workspace"), { status: 403, code: "VOICE_WORKSPACE_REQUIRED" });
  if (workspace.type === "personal_voice") return { sql: `${alias}.personal_workspace_id = ?`, params: [workspace.personal_workspace_id] };
  if (workspace.type === "organisation") return { sql: `(${alias}.organisation_id = ? OR ${alias}.church_id IN (SELECT id FROM churches WHERE org_id = ?))`, params: [workspace.organisation_id, workspace.organisation_id] };
  return { sql: `${alias}.church_id = ?`, params: [workspace.church_id] };
}
function voiceServiceOwner(req) {
  const workspace = req.user.active_workspace;
  if (workspace.type === "personal_voice") return { personal_workspace_id: workspace.personal_workspace_id, church_id: null, organisation_id: null, branch_id: null };
  if (workspace.type === "organisation") return { personal_workspace_id: null, church_id: null, organisation_id: workspace.organisation_id, branch_id: null };
  if (workspace.type === "church" || workspace.type === "branch") return { personal_workspace_id: null, church_id: workspace.church_id, organisation_id: null, branch_id: workspace.branch_id || null };
  throw Object.assign(new Error("Select an organisation, personal Voice or church workspace before creating a service"), { status: 400, code: "VOICE_SERVICE_OWNER_REQUIRED" });
}
function sqlDateTime(value) {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw Object.assign(new Error("Enter a valid service date and time"), { status: 400, code: "INVALID_SERVICE_DATE" });
  return parsed.toISOString().slice(0, 19).replace("T", " ");
}
function servicePayload(input = {}) {
  const title = String(input.title || "").trim();
  if (!title) throw Object.assign(new Error("Service name is required"), { status: 400, code: "SERVICE_TITLE_REQUIRED" });
  const serviceType = String(input.service_type || input.serviceType || "worship").toLowerCase();
  if (!VOICE_SERVICE_TYPES.has(serviceType)) throw Object.assign(new Error("Unsupported service type"), { status: 400, code: "INVALID_SERVICE_TYPE" });
  const recurrenceInput = input.recurrence_rule ?? input.recurrenceRule ?? null;
  let recurrence = null;
  try { recurrence = recurrenceInput ? normalizeRecurrenceRule(recurrenceInput) : null; } catch (error) { throw Object.assign(new Error(error.message), { status: 400, code: "INVALID_RECURRENCE" }); }
  const scheduledStart = sqlDateTime(input.scheduled_start || input.scheduledStart);
  if (recurrence?.frequency === "weekly" && !recurrence.weekdays.length && scheduledStart) recurrence.weekdays = [new Date(scheduledStart).getDay()];
  const requestedStatus = String(input.status || (scheduledStart ? "scheduled" : "draft"));
  return { title: title.slice(0, 255), service_type: serviceType, description: String(input.description || "").trim() || null, scheduled_start: scheduledStart, duration_minutes: input.duration_minutes ? Math.max(1, Number(input.duration_minutes)) : null, timezone: String(input.timezone || "UTC").slice(0, 64), theme: String(input.theme || "").trim().slice(0, 255) || null, preacher: String(input.preacher || "").trim().slice(0, 255) || null, notes: String(input.notes || "").trim() || null, recurrence_rule: recurrence ? JSON.stringify(recurrence) : null, status: VOICE_SERVICE_STATUSES.has(requestedStatus) ? requestedStatus : "draft" };
}
function normalizeService(row) {
  return { ...row, recurrence_rule: row.recurrence_rule ? (typeof row.recurrence_rule === "string" ? JSON.parse(row.recurrence_rule) : row.recurrence_rule) : null };
}
function serviceDateKey(value) { return new Date(value).toISOString().slice(0, 16); }
async function copyServiceItems(serviceId, sourceId, creatorId) {
  const [items] = await db().execute("SELECT * FROM voice_service_items WHERE service_id = ? ORDER BY sequence_no", [sourceId]);
  for (const item of items) await db().execute("INSERT INTO voice_service_items (id, service_id, sequence_no, item_type, title, source_id, content_json, duration_minutes, audience_visible, operator_only, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [newId(), serviceId, item.sequence_no, item.item_type, item.title, item.source_id, item.content_json, item.duration_minutes, item.audience_visible, item.operator_only, "planned", creatorId]);
}
async function ensureRecurringOccurrences(req) {
  const scope = voiceServiceScope(req, "s");
  const [roots] = await db().execute(`SELECT s.* FROM voice_services s WHERE s.recurrence_parent_id IS NULL AND s.recurrence_rule IS NOT NULL AND ${scope.sql}`, scope.params);
  const now = new Date(); const horizon = new Date(now); horizon.setDate(horizon.getDate() + 180); let generated = 0;
  for (const root of roots) {
    const rule = root.recurrence_rule ? (typeof root.recurrence_rule === "string" ? JSON.parse(root.recurrence_rule) : root.recurrence_rule) : null;
    if (!rule || !root.scheduled_start) continue;
    const dates = generateRecurrenceDates(root.scheduled_start, rule, { horizonDays: 180 });
    const [exceptions] = await db().execute("SELECT * FROM voice_service_recurrence_exceptions WHERE series_id = ?", [root.id]);
    const exceptionMap = new Map(exceptions.map(exception => [String(exception.occurrence_key), exception]));
    for (const next of dates) {
      if (next <= now || next > horizon) continue;
      const occurrenceKey = serviceDateKey(next); const exception = exceptionMap.get(occurrenceKey);
      if (exception?.action === "skip") continue;
      const scheduled = exception?.scheduled_start ? new Date(exception.scheduled_start) : next;
      if (Number.isNaN(scheduled.getTime())) continue;
      const override = exception?.override_json ? (typeof exception.override_json === "string" ? JSON.parse(exception.override_json) : exception.override_json) : {};
      const id = newId();
      const result = await db().execute("INSERT IGNORE INTO voice_services (id, personal_workspace_id, church_id, organisation_id, branch_id, created_by, recurrence_parent_id, occurrence_key, title, service_type, description, scheduled_start, duration_minutes, timezone, theme, preacher, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [id, root.personal_workspace_id, root.church_id, root.organisation_id, root.branch_id, root.created_by, root.id, occurrenceKey, override.title || root.title, override.service_type || root.service_type, override.description ?? root.description, scheduled.toISOString().slice(0, 19).replace("T", " "), override.duration_minutes ?? root.duration_minutes, override.timezone || root.timezone, override.theme ?? root.theme, override.preacher ?? root.preacher, override.notes ?? root.notes, exception?.action === "cancel" ? "cancelled" : "scheduled"]);
      if (result[0]?.affectedRows) { generated += 1; await copyServiceItems(id, root.id, root.created_by); }
    }
  }
  return generated;
}
async function serviceById(req, id) {
  const scope = voiceServiceScope(req, "s");
  const [rows] = await db().execute(`SELECT s.* FROM voice_services s WHERE s.id = ? AND ${scope.sql} LIMIT 1`, [id, ...scope.params]);
  if (!rows[0]) throw Object.assign(new Error("Service not found in the active workspace"), { status: 404, code: "SERVICE_NOT_FOUND" });
  const [items] = await db().execute("SELECT * FROM voice_service_items WHERE service_id = ? ORDER BY sequence_no", [id]);
  const [sessions] = await db().execute("SELECT * FROM voice_presentation_sessions WHERE service_id = ? LIMIT 1", [id]);
  return { ...normalizeService(rows[0]), items: items.map(item => ({ ...item, content_json: item.content_json ? (typeof item.content_json === "string" ? JSON.parse(item.content_json) : item.content_json) : {} })), presentation: sessions[0] || null };
}

function presentationWorkspace(req) {
  const workspace = req.user?.active_workspace;
  if (!workspace || workspace.type === "platform") throw Object.assign(new Error("Select a Voice workspace before presenting"), { status: 403, code: "VOICE_WORKSPACE_REQUIRED" });
  return {
    type: workspace.type,
    id: workspace.id,
    key: `workspace:${workspace.id}`,
  };
}

function parsePresentationState(value) {
  if (!value) return {};
  if (typeof value === "object") return value;
  try { return JSON.parse(value); } catch { return {}; }
}

function normalizePresentationSession(row) {
  if (!row) return null;
  return {
    ...row,
    state_json: parsePresentationState(row.state_json),
    state_revision: Number(row.state_revision || 0),
  };
}

async function presentationSessionById(req, sessionId) {
  const workspace = presentationWorkspace(req);
  const [rows] = await db().execute(
    "SELECT * FROM voice_presentation_sessions WHERE id = ? AND workspace_type = ? AND workspace_id = ? LIMIT 1",
    [sessionId, workspace.type, workspace.id],
  );
  if (!rows[0]) throw Object.assign(new Error("Presentation session not found in the active workspace"), { status: 404, code: "PRESENTATION_SESSION_NOT_FOUND" });
  return normalizePresentationSession(rows[0]);
}

function presentationStateFor(service, session) {
  const saved = parsePresentationState(session?.state_json);
  const queue = Array.isArray(saved.queue) && saved.queue.length ? saved.queue : (service?.items || []);
  return {
    workspace_id: session?.workspace_id || null,
    workspace_type: session?.workspace_type || null,
    presentation_session_id: session?.id || null,
    service_id: session?.service_id || service?.id || null,
    service_title: service?.title || null,
    queue,
    current_item_id: session?.current_item_id || saved.current_item_id || null,
    theme_id: saved.theme_id || null,
    theme: saved.theme || null,
    preview: saved.preview || null,
    live: saved.live || null,
    output_status: session?.output_status || saved.output_status || "standby",
    presentation_mode: session?.presentation_mode || saved.presentation_mode || (service ? "scheduled" : "ad_hoc"),
    state_revision: Number(session?.state_revision || 0),
  };
}

async function createOrResumePresentationSession(req, { serviceId = null, mode = "ad_hoc", start = false } = {}) {
  const workspace = presentationWorkspace(req);
  let service = null;
  if (serviceId) {
    service = await serviceById(req, serviceId);
    if (["completed", "cancelled", "missed"].includes(service.status)) throw Object.assign(new Error("This service cannot be started from its current status"), { status: 409, code: "SERVICE_NOT_PRESENTABLE" });
  }
  const sessionKey = `${workspace.key}:${serviceId ? `service:${serviceId}` : "ad-hoc"}`;
  const [existingRows] = await db().execute("SELECT * FROM voice_presentation_sessions WHERE session_key = ? LIMIT 1", [sessionKey]);
  let session = existingRows[0] ? normalizePresentationSession(existingRows[0]) : null;
  if (!session && serviceId) {
    const [legacyRows] = await db().execute("SELECT * FROM voice_presentation_sessions WHERE service_id = ? LIMIT 1", [serviceId]);
    if (legacyRows[0]) session = normalizePresentationSession(legacyRows[0]);
  }
  const initialState = presentationStateFor(service, session);
  if (!session) {
    const id = newId();
    await db().execute(
      "INSERT INTO voice_presentation_sessions (id, service_id, workspace_type, workspace_id, session_key, status, presentation_mode, output_status, state_json, state_revision, started_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)",
      [id, serviceId, workspace.type, workspace.id, sessionKey, start ? "live" : "standby", service ? "scheduled" : mode, start ? "live" : "standby", jsonColumn(initialState, {}), start ? new Date() : null, req.user.id],
    );
    session = normalizePresentationSession((await db().execute("SELECT * FROM voice_presentation_sessions WHERE id = ?", [id]))[0][0]);
  } else {
    await db().execute(
      "UPDATE voice_presentation_sessions SET workspace_type = ?, workspace_id = ?, session_key = ?, presentation_mode = ?, status = CASE WHEN ? THEN 'live' ELSE status END, output_status = CASE WHEN ? THEN 'live' ELSE output_status END, started_at = CASE WHEN ? THEN COALESCE(started_at, NOW()) ELSE started_at END, ended_at = NULL WHERE id = ?",
      [workspace.type, workspace.id, sessionKey, service ? "scheduled" : mode, start, start, start, session.id],
    );
    session = normalizePresentationSession((await db().execute("SELECT * FROM voice_presentation_sessions WHERE id = ?", [session.id]))[0][0]);
  }
  if (start && service && service.status !== "in_progress") {
    await db().execute("UPDATE voice_services SET status = 'in_progress', started_at = COALESCE(started_at, NOW()), last_opened_at = NOW() WHERE id = ?", [service.id]);
    service = await serviceById(req, service.id);
  }
  return { session, service, state: presentationStateFor(service, session) };
}

function validPresentationOutput(value) {
  return new Set(["standby", "live", "cleared", "blackout", "disconnected", "ended"]).has(String(value || "standby"));
}

async function validatePresentationState(req, session, body = {}) {
  let service = null;
  if (session.service_id) service = await serviceById(req, session.service_id);
  const currentState = presentationStateFor(service, session);
  const next = { ...currentState, ...(body.state || {}) };
  if (next.theme_id) {
    next.theme = await voiceThemeById(req, next.theme_id);
  } else if (next.theme?.id) {
    next.theme = await voiceThemeById(req, next.theme.id);
    next.theme_id = next.theme.id;
  }
  const queue = Array.isArray(next.queue) ? next.queue : currentState.queue;
  const queueIds = queue.map(item => item?.id).filter(Boolean);
  if (new Set(queueIds).size !== queueIds.length) throw Object.assign(new Error("Presentation queue contains duplicate item IDs"), { status: 400, code: "DUPLICATE_PRESENTATION_ITEM" });
  if (service) {
    const allowed = new Map(service.items.map(item => [item.id, item]));
    if (queueIds.some(id => !allowed.has(id))) throw Object.assign(new Error("Presentation queue contains an item from another service"), { status: 400, code: "CROSS_SERVICE_ITEM" });
    for (const id of [next.current_item_id, next.live_item_id]) if (id && !allowed.has(id)) throw Object.assign(new Error("Presentation item does not belong to the selected service"), { status: 400, code: "PRESENTATION_ITEM_NOT_FOUND" });
    const liveItem = next.live_item_id ? allowed.get(next.live_item_id) : null;
    if (liveItem?.operator_only && next.output_status === "live") throw Object.assign(new Error("Operator-only content cannot be sent to the audience"), { status: 400, code: "OPERATOR_ONLY_LIVE" });
  }
  if (!validPresentationOutput(next.output_status)) throw Object.assign(new Error("Invalid presentation output status"), { status: 400, code: "INVALID_OUTPUT_STATUS" });
  return { ...next, queue, service };
}

app.get("/api/voice/services/upcoming", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "read"); await ensureRecurringOccurrences(req);
    const scope = voiceServiceScope(req, "s");
    const [rows] = await db().execute(`SELECT s.*, COUNT(i.id) AS item_count FROM voice_services s LEFT JOIN voice_service_items i ON i.service_id = s.id WHERE ${scope.sql} AND ((s.status = 'in_progress') OR (s.status IN ('scheduled','ready') AND s.scheduled_start >= NOW())) GROUP BY s.id ORDER BY CASE WHEN s.status = 'in_progress' THEN 0 ELSE 1 END, s.scheduled_start ASC LIMIT 1`, scope.params);
    res.json({ data: rows[0] ? normalizeService(rows[0]) : null, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.get("/api/voice/themes", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "read");
    const scope = voiceThemeScope(req, "t");
    const [rows] = await db().execute(`SELECT t.* FROM voice_presentation_themes t WHERE t.status = 'active' AND ${scope.sql} ORDER BY t.is_global DESC, t.is_default DESC, t.name ASC`, scope.params);
    res.json({ data: rows.map(normalizeVoiceTheme), error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/themes", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const owner = voiceThemeOwner(req);
    const input = normalizeVoiceThemeInput(req.body);
    const id = newId();
    await db().execute(
      "INSERT INTO voice_presentation_themes (id, personal_workspace_id, church_id, organisation_id, created_by, name, description, background_color, text_color, accent_color, font_family, font_size, text_alignment, reference_position, background_url, overlay_color, safe_margin, is_global, is_default, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'active')",
      [id, owner.personal_workspace_id, owner.church_id, owner.organisation_id, req.user.id, input.name, input.description, input.background_color, input.text_color, input.accent_color, input.font_family, input.font_size, input.text_alignment, input.reference_position, input.background_url, input.overlay_color, input.safe_margin],
    );
    res.status(201).json({ data: await voiceThemeById(req, id), error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.put("/api/voice/themes/:themeId", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const current = await voiceThemeById(req, req.params.themeId, { writable: true });
    const input = normalizeVoiceThemeInput({ ...current, ...req.body }, current);
    await db().execute(
      "UPDATE voice_presentation_themes SET name = ?, description = ?, background_color = ?, text_color = ?, accent_color = ?, font_family = ?, font_size = ?, text_alignment = ?, reference_position = ?, background_url = ?, overlay_color = ?, safe_margin = ? WHERE id = ?",
      [input.name, input.description, input.background_color, input.text_color, input.accent_color, input.font_family, input.font_size, input.text_alignment, input.reference_position, input.background_url, input.overlay_color, input.safe_margin, current.id],
    );
    res.json({ data: await voiceThemeById(req, current.id), error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/themes/:themeId/duplicate", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const source = await voiceThemeById(req, req.params.themeId);
    const owner = voiceThemeOwner(req);
    const input = normalizeVoiceThemeInput({ ...source, name: String(req.body.name || `${source.name} copy`).trim() }, source);
    const id = newId();
    await db().execute(
      "INSERT INTO voice_presentation_themes (id, personal_workspace_id, church_id, organisation_id, created_by, name, description, background_color, text_color, accent_color, font_family, font_size, text_alignment, reference_position, background_url, overlay_color, safe_margin, is_global, is_default, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'active')",
      [id, owner.personal_workspace_id, owner.church_id, owner.organisation_id, req.user.id, input.name, input.description, input.background_color, input.text_color, input.accent_color, input.font_family, input.font_size, input.text_alignment, input.reference_position, input.background_url, input.overlay_color, input.safe_margin],
    );
    res.status(201).json({ data: await voiceThemeById(req, id), error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.delete("/api/voice/themes/:themeId", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const current = await voiceThemeById(req, req.params.themeId, { writable: true });
    await db().execute("UPDATE voice_presentation_themes SET status = 'archived', is_default = 0 WHERE id = ?", [current.id]);
    res.json({ data: { id: current.id, status: "archived" }, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/themes/:themeId/default", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const current = await voiceThemeById(req, req.params.themeId, { writable: true });
    const owner = voiceThemeOwner(req);
    const ownerWhere = owner.personal_workspace_id ? "personal_workspace_id = ? AND church_id IS NULL AND organisation_id IS NULL" : owner.organisation_id ? "organisation_id = ? AND personal_workspace_id IS NULL AND church_id IS NULL" : "church_id = ? AND personal_workspace_id IS NULL AND organisation_id IS NULL";
    const ownerId = owner.personal_workspace_id || owner.organisation_id || owner.church_id;
    await db().execute(`UPDATE voice_presentation_themes SET is_default = 0 WHERE ${ownerWhere} AND status = 'active'`, [ownerId]);
    await db().execute("UPDATE voice_presentation_themes SET is_default = 1 WHERE id = ?", [current.id]);
    res.json({ data: await voiceThemeById(req, current.id), error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/presentation/session", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const result = await createOrResumePresentationSession(req, { serviceId: String(req.body.service_id || "").trim() || null, mode: String(req.body.mode || "ad_hoc"), start: Boolean(req.body.start) });
    res.status(201).json({ data: result, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.get("/api/voice/presentation/session/:sessionId", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "read");
    const session = await presentationSessionById(req, req.params.sessionId);
    const service = session.service_id ? await serviceById(req, session.service_id) : null;
    res.json({ data: { session, service, state: presentationStateFor(service, session) }, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.put("/api/voice/presentation/session/:sessionId/state", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const session = await presentationSessionById(req, req.params.sessionId);
    const expectedRevision = Number(req.body.expected_revision ?? session.state_revision);
    if (expectedRevision !== session.state_revision) throw Object.assign(new Error("Presentation state is stale; reload the active session"), { status: 409, code: "PRESENTATION_STATE_STALE" });
    const next = await validatePresentationState(req, session, req.body);
    const revision = session.state_revision + 1;
    const state = { ...next, state_revision: revision, presentation_session_id: session.id };
    const [result] = await db().execute("UPDATE voice_presentation_sessions SET current_item_id = ?, live_item_id = ?, output_status = ?, state_json = ?, state_revision = ?, status = CASE WHEN ? IN ('live','cleared','blackout') THEN 'live' ELSE status END WHERE id = ? AND state_revision = ?", [next.current_item_id || null, next.live_item_id || null, next.output_status, jsonColumn(state, {}), revision, next.output_status, session.id, expectedRevision]);
    if (!result.affectedRows) throw Object.assign(new Error("Presentation state changed in another operator"), { status: 409, code: "PRESENTATION_STATE_CONFLICT" });
    const updated = await presentationSessionById(req, session.id);
    res.json({ data: { session: updated, service: next.service, state: presentationStateFor(next.service, updated) }, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/services/:serviceId/presentation/start", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const result = await createOrResumePresentationSession(req, { serviceId: req.params.serviceId, mode: "scheduled", start: true });
    res.json({ data: result, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/presentation/session/:sessionId/end", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const session = await presentationSessionById(req, req.params.sessionId);
    await db().execute("UPDATE voice_presentation_sessions SET status = 'ended', output_status = 'ended', ended_at = COALESCE(ended_at, NOW()), state_revision = state_revision + 1 WHERE id = ?", [session.id]);
    res.json({ data: await presentationSessionById(req, session.id), error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/presentation/session/:sessionId/projection-token", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const session = await presentationSessionById(req, req.params.sessionId);
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    await db().execute("UPDATE voice_presentation_sessions SET projection_token_hash = ? WHERE id = ?", [tokenHash, session.id]);
    res.json({ data: { token, session_id: session.id }, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.get("/api/public/voice/projection/:sessionId", async (req, res) => {
  try {
    const token = String(req.query.token || "");
    if (!token) return res.status(401).json({ error: "Projection token required", code: "PROJECTION_TOKEN_REQUIRED" });
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const [rows] = await db().execute("SELECT id, service_id, workspace_type, workspace_id, status, output_status, state_json, state_revision FROM voice_presentation_sessions WHERE id = ? AND projection_token_hash = ? LIMIT 1", [req.params.sessionId, tokenHash]);
    if (!rows[0]) return res.status(403).json({ error: "Projection token is invalid or expired", code: "PROJECTION_TOKEN_INVALID" });
    res.json({ data: normalizePresentationSession(rows[0]), error: null });
  } catch (error) { res.status(500).json({ error: error.message, code: "PROJECTION_LOAD_FAILED" }); }
});

app.get("/api/voice/services", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "read"); await ensureRecurringOccurrences(req);
    const scope = voiceServiceScope(req, "s"); const clauses = [scope.sql]; const params = [...scope.params];
    if (req.query.status) { const statuses = String(req.query.status).split(",").map(value => value.trim()).filter(value => VOICE_SERVICE_STATUSES.has(value)); if (statuses.length === 1) { clauses.push("s.status = ?"); params.push(statuses[0]); } else if (statuses.length > 1) { clauses.push(`s.status IN (${statuses.map(() => "?").join(",")})`); params.push(...statuses); } }
    if (req.query.search) { clauses.push("(s.title LIKE ? OR s.preacher LIKE ? OR s.theme LIKE ?)"); const like = `%${String(req.query.search).trim()}%`; params.push(like, like, like); }
    if (req.query.from) { clauses.push("s.scheduled_start >= ?"); params.push(sqlDateTime(req.query.from)); }
    if (req.query.to) { clauses.push("s.scheduled_start <= ?"); params.push(sqlDateTime(req.query.to)); }
    const page = Math.max(1, Number(req.query.page || 1)); const pageSize = Math.min(100, Math.max(1, Number(req.query.page_size || 20))); const where = clauses.join(" AND ");
    const [countRows] = await db().execute(`SELECT COUNT(*) AS total FROM voice_services s WHERE ${where}`, params);
    const [rows] = await db().execute(`SELECT s.*, COUNT(i.id) AS item_count FROM voice_services s LEFT JOIN voice_service_items i ON i.service_id = s.id WHERE ${where} GROUP BY s.id ORDER BY COALESCE(s.scheduled_start, '9999-12-31') ASC, s.updated_at DESC LIMIT ? OFFSET ?`, [...params, pageSize, (page - 1) * pageSize]);
    res.json({ data: rows.map(normalizeService), page, page_size: pageSize, total: Number(countRows[0]?.total || 0), error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/scheduler/generate", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const generated = await ensureRecurringOccurrences(req);
    res.json({ data: { generated }, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.get("/api/voice/services/calendar", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "read"); await ensureRecurringOccurrences(req);
    const scope = voiceServiceScope(req, "s"); const clauses = [scope.sql]; const params = [...scope.params];
    if (req.query.from) { clauses.push("s.scheduled_start >= ?"); params.push(sqlDateTime(req.query.from)); }
    if (req.query.to) { clauses.push("s.scheduled_start <= ?"); params.push(sqlDateTime(req.query.to)); }
    if (req.query.status) { const statuses = String(req.query.status).split(",").map(value => value.trim()).filter(value => VOICE_SERVICE_STATUSES.has(value)); if (statuses.length) { clauses.push(`s.status IN (${statuses.map(() => "?").join(",")})`); params.push(...statuses); } }
    if (req.query.service_type) { const types = String(req.query.service_type).split(",").map(value => value.trim()).filter(value => VOICE_SERVICE_TYPES.has(value)); if (types.length) { clauses.push(`s.service_type IN (${types.map(() => "?").join(",")})`); params.push(...types); } }
    if (req.query.search) { clauses.push("(s.title LIKE ? OR s.preacher LIKE ? OR s.theme LIKE ?)"); const like = `%${String(req.query.search).trim()}%`; params.push(like, like, like); }
    const limit = Math.min(500, Math.max(1, Number(req.query.limit || 250)));
    const [rows] = await db().execute(`SELECT s.*, COUNT(i.id) AS item_count FROM voice_services s LEFT JOIN voice_service_items i ON i.service_id = s.id WHERE ${clauses.join(" AND ")} GROUP BY s.id ORDER BY s.scheduled_start ASC LIMIT ?`, [...params, limit]);
    res.json({ data: rows.map(normalizeService), limit, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/services/:serviceId/occurrences/:occurrenceKey/exception", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const service = await serviceById(req, req.params.serviceId);
    const seriesId = service.recurrence_parent_id || service.id;
    const root = await serviceById(req, seriesId);
    if (!root.recurrence_rule) throw Object.assign(new Error("This service is not a recurring series"), { status: 409, code: "NOT_RECURRING" });
    const action = String(req.body.action || "skip").toLowerCase();
    if (!["skip", "cancel", "reschedule", "edit"].includes(action)) throw Object.assign(new Error("Exception action must be skip, cancel, reschedule or edit"), { status: 400, code: "INVALID_RECURRENCE_EXCEPTION" });
    const occurrenceKey = String(req.params.occurrenceKey || service.occurrence_key || "").trim();
    if (!occurrenceKey) throw Object.assign(new Error("Occurrence key is required"), { status: 400, code: "OCCURRENCE_KEY_REQUIRED" });
    const scheduledStart = req.body.scheduled_start ? sqlDateTime(req.body.scheduled_start) : null;
    const override = req.body.override && typeof req.body.override === "object" ? req.body.override : null;
    await db().execute("INSERT INTO voice_service_recurrence_exceptions (id, series_id, occurrence_key, action, scheduled_start, override_json, created_by) VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE action = VALUES(action), scheduled_start = VALUES(scheduled_start), override_json = VALUES(override_json), created_by = VALUES(created_by)", [newId(), seriesId, occurrenceKey, action, scheduledStart, override ? jsonColumn(override, {}) : null, req.user.id]);
    if (service.recurrence_parent_id) {
      if (action === "skip" || action === "cancel") await db().execute("UPDATE voice_services SET status = 'cancelled' WHERE id = ?", [service.id]);
      if (action === "reschedule" && scheduledStart) await db().execute("UPDATE voice_services SET scheduled_start = ?, status = 'scheduled' WHERE id = ?", [scheduledStart, service.id]);
      if (action === "edit" && override) await db().execute("UPDATE voice_services SET title = COALESCE(?, title), description = COALESCE(?, description), theme = COALESCE(?, theme), preacher = COALESCE(?, preacher), notes = COALESCE(?, notes), duration_minutes = COALESCE(?, duration_minutes) WHERE id = ?", [override.title || null, override.description || null, override.theme || null, override.preacher || null, override.notes || null, override.duration_minutes ?? null, service.id]);
    }
    res.status(201).json({ data: await serviceById(req, service.id), error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/services/:serviceId/series/end", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const service = await serviceById(req, req.params.serviceId); const seriesId = service.recurrence_parent_id || service.id;
    await db().execute("UPDATE voice_services SET recurrence_rule = NULL WHERE id = ?", [seriesId]);
    res.json({ data: await serviceById(req, seriesId), error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

function templateScope(req, alias = "t") {
  const workspace = req.user?.active_workspace;
  if (!workspace || workspace.type === "platform") throw Object.assign(new Error("Select a Shema Voice workspace"), { status: 403, code: "VOICE_WORKSPACE_REQUIRED" });
  if (workspace.type === "personal_voice") return { sql: `${alias}.personal_workspace_id = ?`, params: [workspace.personal_workspace_id] };
  if (workspace.type === "organisation") return { sql: `(${alias}.organisation_id = ? OR ${alias}.church_id IN (SELECT id FROM churches WHERE org_id = ?))`, params: [workspace.organisation_id, workspace.organisation_id] };
  return { sql: `${alias}.church_id = ?`, params: [workspace.church_id] };
}
async function templateById(req, id) {
  const scope = templateScope(req, "t");
  const [rows] = await db().execute(`SELECT t.* FROM voice_service_templates t WHERE t.id = ? AND t.status = 'active' AND ${scope.sql} LIMIT 1`, [id, ...scope.params]);
  if (!rows[0]) throw Object.assign(new Error("Service template not found in the active workspace"), { status: 404, code: "SERVICE_TEMPLATE_NOT_FOUND" });
  const [items] = await db().execute("SELECT * FROM voice_service_template_items WHERE template_id = ? ORDER BY sequence_no", [id]);
  return { ...rows[0], items: items.map(item => ({ ...item, content_json: item.content_json ? (typeof item.content_json === "string" ? JSON.parse(item.content_json) : item.content_json) : {} })) };
}
function readyValidation(service) {
  const invalid = (service.items || []).filter(item => {
    const content = item.content_json || {};
    return content.valid === false || content.validation?.valid === false || content.invalid === true;
  });
  return invalid;
}

app.get("/api/voice/services/:serviceId", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "read"); res.json({ data: await serviceById(req, req.params.serviceId), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.post("/api/voice/services", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write"); const owner = voiceServiceOwner(req); const input = servicePayload(req.body); const id = newId();
    await db().execute("INSERT INTO voice_services (id, personal_workspace_id, church_id, organisation_id, branch_id, created_by, title, service_type, description, scheduled_start, duration_minutes, timezone, theme, preacher, notes, recurrence_rule, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [id, owner.personal_workspace_id, owner.church_id, owner.organisation_id, owner.branch_id, req.user.id, input.title, input.service_type, input.description, input.scheduled_start, input.duration_minutes, input.timezone, input.theme, input.preacher, input.notes, input.recurrence_rule, input.status]);
    const sourceId = String(req.body.duplicate_id || req.body.template_id || "").trim();
    if (sourceId) { const sourceTable = req.body.template_id ? "voice_service_template_items" : "voice_service_items"; const [sourceRows] = await db().execute(`SELECT * FROM ${sourceTable} WHERE ${req.body.template_id ? "template_id" : "service_id"} = ? ORDER BY sequence_no`, [sourceId]); for (const item of sourceRows) await db().execute("INSERT INTO voice_service_items (id, service_id, sequence_no, item_type, title, source_id, content_json, duration_minutes, audience_visible, operator_only, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [newId(), id, item.sequence_no, item.item_type, item.title, item.source_id || null, item.content_json || null, item.duration_minutes, item.audience_visible, item.operator_only, "planned", req.user.id]); }
    res.status(201).json({ data: await serviceById(req, id), error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});
app.put("/api/voice/services/:serviceId", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); const existing = await serviceById(req, req.params.serviceId); const input = servicePayload({ ...existing, ...req.body }); await db().execute("UPDATE voice_services SET title = ?, service_type = ?, description = ?, scheduled_start = ?, duration_minutes = ?, timezone = ?, theme = ?, preacher = ?, notes = ?, recurrence_rule = ?, status = ? WHERE id = ?", [input.title, input.service_type, input.description, input.scheduled_start, input.duration_minutes, input.timezone, input.theme, input.preacher, input.notes, input.recurrence_rule, input.status, req.params.serviceId]); res.json({ data: await serviceById(req, req.params.serviceId), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.post("/api/voice/services/:serviceId/items", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); await serviceById(req, req.params.serviceId); const type = String(req.body.item_type || req.body.type || "instruction").toLowerCase(); if (!VOICE_ITEM_TYPES.has(type)) throw Object.assign(new Error("Unsupported service item type"), { status: 400 }); const [maxRows] = await db().execute("SELECT COALESCE(MAX(sequence_no), 0) AS max_sequence FROM voice_service_items WHERE service_id = ?", [req.params.serviceId]); const id = newId(); await db().execute("INSERT INTO voice_service_items (id, service_id, sequence_no, item_type, title, source_id, content_json, duration_minutes, audience_visible, operator_only, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [id, req.params.serviceId, Number(maxRows[0].max_sequence) + 1, type, String(req.body.title || "Untitled item").trim().slice(0, 255), req.body.source_id || null, jsonColumn(req.body.content_json ?? req.body.content, {}), req.body.duration_minutes || null, req.body.audience_visible === false ? 0 : 1, req.body.operator_only ? 1 : 0, req.user.id]); res.status(201).json({ data: await serviceById(req, req.params.serviceId), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.put("/api/voice/services/:serviceId/items/:itemId", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); await serviceById(req, req.params.serviceId); await db().execute("UPDATE voice_service_items SET title = COALESCE(?, title), duration_minutes = COALESCE(?, duration_minutes), content_json = COALESCE(?, content_json), audience_visible = COALESCE(?, audience_visible), operator_only = COALESCE(?, operator_only) WHERE id = ? AND service_id = ?", [req.body.title || null, req.body.duration_minutes ?? null, req.body.content_json === undefined ? null : jsonColumn(req.body.content_json, {}), req.body.audience_visible === undefined ? null : (req.body.audience_visible ? 1 : 0), req.body.operator_only === undefined ? null : (req.body.operator_only ? 1 : 0), req.params.itemId, req.params.serviceId]); res.json({ data: await serviceById(req, req.params.serviceId), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.post("/api/voice/services/:serviceId/items/:itemId/duplicate", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); const service = await serviceById(req, req.params.serviceId); const source = service.items.find(item => item.id === req.params.itemId); if (!source) throw Object.assign(new Error("Service item not found"), { status: 404, code: "SERVICE_ITEM_NOT_FOUND" }); const [maxRows] = await db().execute("SELECT COALESCE(MAX(sequence_no), 0) AS max_sequence FROM voice_service_items WHERE service_id = ?", [service.id]); await db().execute("INSERT INTO voice_service_items (id, service_id, sequence_no, item_type, title, source_id, content_json, duration_minutes, audience_visible, operator_only, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [newId(), service.id, Number(maxRows[0].max_sequence) + 1, source.item_type, `${source.title} — copy`, source.source_id || null, jsonColumn(source.content_json, {}), source.duration_minutes, source.audience_visible, source.operator_only, "planned", req.user.id]); res.status(201).json({ data: await serviceById(req, service.id), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.delete("/api/voice/services/:serviceId/items/:itemId", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); await serviceById(req, req.params.serviceId); await db().execute("DELETE FROM voice_service_items WHERE id = ? AND service_id = ?", [req.params.itemId, req.params.serviceId]); const [items] = await db().execute("SELECT id FROM voice_service_items WHERE service_id = ? ORDER BY sequence_no", [req.params.serviceId]); for (const [index, item] of items.entries()) await db().execute("UPDATE voice_service_items SET sequence_no = ? WHERE id = ?", [index + 1, item.id]); res.json({ data: await serviceById(req, req.params.serviceId), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.post("/api/voice/services/:serviceId/reorder", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); const service = await serviceById(req, req.params.serviceId); const ids = Array.isArray(req.body.item_ids) ? req.body.item_ids.map(String) : []; const current = service.items.map(item => item.id); if (ids.length !== current.length || new Set(ids).size !== ids.length || ids.some(id => !current.includes(id))) throw Object.assign(new Error("Reorder must contain each item from this service exactly once"), { status: 400, code: "INVALID_SERVICE_ORDER" }); const connection = await db().getConnection(); try { await connection.beginTransaction(); await connection.execute("UPDATE voice_service_items SET sequence_no = sequence_no + 100000 WHERE service_id = ?", [service.id]); for (const [index, id] of ids.entries()) await connection.execute("UPDATE voice_service_items SET sequence_no = ? WHERE id = ? AND service_id = ?", [index + 1, id, service.id]); await connection.commit(); } catch (error) { await connection.rollback(); throw error; } finally { connection.release(); } res.json({ data: await serviceById(req, service.id), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.post("/api/voice/services/:serviceId/transition", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const existing = await serviceById(req, req.params.serviceId);
    const status = String(req.body.status || "");
    if (!VOICE_SERVICE_STATUSES.has(status)) throw Object.assign(new Error("Invalid service status"), { status: 400, code: "INVALID_SERVICE_STATUS" });
    const allowed = {
      draft: new Set(["draft", "scheduled", "cancelled"]),
      scheduled: new Set(["scheduled", "ready", "in_progress", "cancelled", "missed"]),
      ready: new Set(["ready", "in_progress", "cancelled"]),
      in_progress: new Set(["in_progress", "ready", "completed", "cancelled"]),
      completed: new Set(["completed"]),
      cancelled: new Set(["cancelled"]),
      missed: new Set(["missed"]),
    };
    if (!allowed[existing.status]?.has(status)) throw Object.assign(new Error(`Cannot move a ${existing.status} service to ${status}`), { status: 409, code: "INVALID_SERVICE_TRANSITION" });
    if (status === "in_progress") {
      const result = await createOrResumePresentationSession(req, { serviceId: req.params.serviceId, mode: "scheduled", start: true });
      return res.json({ data: result.service, presentation: result, error: null });
    }
    const timestamps = status === "completed" ? ", ended_at = COALESCE(ended_at, NOW())" : "";
    await db().execute(`UPDATE voice_services SET status = ?${timestamps}, last_opened_at = NOW() WHERE id = ?`, [status, req.params.serviceId]);
    if (status === "completed" || status === "cancelled") await db().execute("UPDATE voice_presentation_sessions SET status = 'ended', output_status = 'ended', ended_at = COALESCE(ended_at, NOW()), state_revision = state_revision + 1 WHERE service_id = ?", [req.params.serviceId]);
    res.json({ data: await serviceById(req, req.params.serviceId), error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});
app.post("/api/voice/services/:serviceId/presentation/current", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write");
    const result = await createOrResumePresentationSession(req, { serviceId: req.params.serviceId, mode: "scheduled", start: true });
    const state = { ...result.state, current_item_id: req.body.current_item_id || null, live_item_id: req.body.live_item_id || null, output_status: "live" };
    const updated = await validatePresentationState(req, result.session, { state });
    await db().execute("UPDATE voice_presentation_sessions SET current_item_id = ?, live_item_id = ?, output_status = 'live', state_json = ?, state_revision = state_revision + 1, status = 'live' WHERE id = ?", [updated.current_item_id || null, updated.live_item_id || null, jsonColumn({ ...state, current_item_id: updated.current_item_id, live_item_id: updated.live_item_id }, {}), result.session.id]);
    res.json({ data: await serviceById(req, req.params.serviceId), error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});
app.post("/api/voice/services/:serviceId/mark-ready", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); const service = await serviceById(req, req.params.serviceId); const invalid = readyValidation(service); if (invalid.length) throw Object.assign(new Error(`Resolve ${invalid.length} invalid service item${invalid.length === 1 ? "" : "s"} before marking ready`), { status: 409, code: "SERVICE_NOT_READY", items: invalid.map(item => item.id) }); if (!["draft", "scheduled", "ready"].includes(service.status)) throw Object.assign(new Error("Only draft or scheduled services can be marked ready"), { status: 409, code: "INVALID_READY_TRANSITION" }); await db().execute("UPDATE voice_services SET status = 'ready', last_opened_at = NOW() WHERE id = ?", [service.id]); res.json({ data: await serviceById(req, service.id), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code, items: error.items }); } });
app.post("/api/voice/services/:serviceId/duplicate", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); const source = await serviceById(req, req.params.serviceId); const owner = voiceServiceOwner(req); const input = servicePayload({ ...source, ...req.body, title: req.body.title || `${source.title} — copy`, scheduled_start: req.body.scheduled_start || null, status: req.body.scheduled_start ? "scheduled" : "draft" }); const id = newId(); await db().execute("INSERT INTO voice_services (id, personal_workspace_id, church_id, organisation_id, branch_id, created_by, title, service_type, description, scheduled_start, duration_minutes, timezone, theme, preacher, notes, recurrence_rule, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [id, owner.personal_workspace_id, owner.church_id, owner.organisation_id, owner.branch_id, req.user.id, input.title, input.service_type, input.description, input.scheduled_start, input.duration_minutes, input.timezone, input.theme, input.preacher, input.notes, null, input.status]); await copyServiceItems(id, source.id, req.user.id); res.status(201).json({ data: await serviceById(req, id), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.post("/api/voice/services/:serviceId/template", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); const service = await serviceById(req, req.params.serviceId); const owner = voiceServiceOwner(req); const name = String(req.body.name || `${service.title} template`).trim(); if (!name) throw Object.assign(new Error("Template name is required"), { status: 400 }); const id = newId(); await db().execute("INSERT INTO voice_service_templates (id, personal_workspace_id, church_id, organisation_id, created_by, name, service_type, description, default_theme) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", [id, owner.personal_workspace_id, owner.church_id, owner.organisation_id, req.user.id, name, service.service_type, req.body.description || service.description || service.notes || null, req.body.default_theme || service.default_theme || null]); for (const item of service.items) await db().execute("INSERT INTO voice_service_template_items (id, template_id, sequence_no, item_type, title, source_id, content_json, duration_minutes, audience_visible, operator_only) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [newId(), id, item.sequence_no, item.item_type, item.title, item.source_id || null, jsonColumn(item.content_json, {}), item.duration_minutes, item.audience_visible, item.operator_only]); res.status(201).json({ data: await templateById(req, id), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.get("/api/voice/service-templates/:templateId", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "read"); res.json({ data: await templateById(req, req.params.templateId), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.post("/api/voice/service-templates/:templateId/items", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); await templateById(req, req.params.templateId); const type = String(req.body.item_type || "instruction").toLowerCase(); if (!VOICE_ITEM_TYPES.has(type)) throw Object.assign(new Error("Unsupported template item type"), { status: 400, code: "INVALID_TEMPLATE_ITEM_TYPE" }); const [maxRows] = await db().execute("SELECT COALESCE(MAX(sequence_no), 0) AS max_sequence FROM voice_service_template_items WHERE template_id = ?", [req.params.templateId]); await db().execute("INSERT INTO voice_service_template_items (id, template_id, sequence_no, item_type, title, source_id, content_json, duration_minutes, audience_visible, operator_only) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [newId(), req.params.templateId, Number(maxRows[0].max_sequence) + 1, type, String(req.body.title || "Untitled item").trim().slice(0, 255), req.body.source_id || null, jsonColumn(req.body.content_json ?? {}, {}), req.body.duration_minutes ? Math.max(1, Number(req.body.duration_minutes)) : null, req.body.audience_visible === false ? 0 : 1, req.body.operator_only ? 1 : 0]); res.status(201).json({ data: await templateById(req, req.params.templateId), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.put("/api/voice/service-templates/:templateId/items/:itemId", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); await templateById(req, req.params.templateId); const [result] = await db().execute("UPDATE voice_service_template_items SET title = COALESCE(?, title), duration_minutes = COALESCE(?, duration_minutes), content_json = COALESCE(?, content_json), audience_visible = COALESCE(?, audience_visible), operator_only = COALESCE(?, operator_only) WHERE id = ? AND template_id = ?", [req.body.title || null, req.body.duration_minutes ?? null, req.body.content_json === undefined ? null : jsonColumn(req.body.content_json, {}), req.body.audience_visible === undefined ? null : (req.body.audience_visible ? 1 : 0), req.body.operator_only === undefined ? null : (req.body.operator_only ? 1 : 0), req.params.itemId, req.params.templateId]); if (!result.affectedRows) throw Object.assign(new Error("Template item not found"), { status: 404, code: "TEMPLATE_ITEM_NOT_FOUND" }); res.json({ data: await templateById(req, req.params.templateId), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.post("/api/voice/service-templates/:templateId/items/:itemId/duplicate", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); const template = await templateById(req, req.params.templateId); const source = template.items.find(item => item.id === req.params.itemId); if (!source) throw Object.assign(new Error("Template item not found"), { status: 404, code: "TEMPLATE_ITEM_NOT_FOUND" }); const [maxRows] = await db().execute("SELECT COALESCE(MAX(sequence_no), 0) AS max_sequence FROM voice_service_template_items WHERE template_id = ?", [template.id]); await db().execute("INSERT INTO voice_service_template_items (id, template_id, sequence_no, item_type, title, source_id, content_json, duration_minutes, audience_visible, operator_only) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [newId(), template.id, Number(maxRows[0].max_sequence) + 1, source.item_type, `${source.title} — copy`, source.source_id || null, jsonColumn(source.content_json, {}), source.duration_minutes, source.audience_visible, source.operator_only]); res.status(201).json({ data: await templateById(req, template.id), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.delete("/api/voice/service-templates/:templateId/items/:itemId", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); const template = await templateById(req, req.params.templateId); const [result] = await db().execute("DELETE FROM voice_service_template_items WHERE id = ? AND template_id = ?", [req.params.itemId, template.id]); if (!result.affectedRows) throw Object.assign(new Error("Template item not found"), { status: 404, code: "TEMPLATE_ITEM_NOT_FOUND" }); const [items] = await db().execute("SELECT id FROM voice_service_template_items WHERE template_id = ? ORDER BY sequence_no", [template.id]); for (const [index, item] of items.entries()) await db().execute("UPDATE voice_service_template_items SET sequence_no = ? WHERE id = ?", [index + 1, item.id]); res.json({ data: await templateById(req, template.id), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.post("/api/voice/service-templates/:templateId/reorder", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); const template = await templateById(req, req.params.templateId); const ids = Array.isArray(req.body.item_ids) ? req.body.item_ids.map(String) : []; const current = template.items.map(item => item.id); if (ids.length !== current.length || new Set(ids).size !== ids.length || ids.some(id => !current.includes(id))) throw Object.assign(new Error("Reorder must contain each template item exactly once"), { status: 400, code: "INVALID_TEMPLATE_ORDER" }); const connection = await db().getConnection(); try { await connection.beginTransaction(); await connection.execute("UPDATE voice_service_template_items SET sequence_no = sequence_no + 100000 WHERE template_id = ?", [template.id]); for (const [index, id] of ids.entries()) await connection.execute("UPDATE voice_service_template_items SET sequence_no = ? WHERE id = ? AND template_id = ?", [index + 1, id, template.id]); await connection.commit(); } catch (error) { await connection.rollback(); throw error; } finally { connection.release(); } res.json({ data: await templateById(req, template.id), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.put("/api/voice/service-templates/:templateId", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); const template = await templateById(req, req.params.templateId); const name = String(req.body.name ?? template.name).trim(); if (!name) throw Object.assign(new Error("Template name is required"), { status: 400, code: "TEMPLATE_NAME_REQUIRED" }); const serviceType = String(req.body.service_type ?? template.service_type).toLowerCase(); if (!VOICE_SERVICE_TYPES.has(serviceType)) throw Object.assign(new Error("Unsupported service type"), { status: 400, code: "INVALID_SERVICE_TYPE" }); await db().execute("UPDATE voice_service_templates SET name = ?, service_type = ?, description = ?, default_theme = ? WHERE id = ?", [name.slice(0, 255), serviceType, req.body.description ?? template.description ?? null, req.body.default_theme ?? template.default_theme ?? null, template.id]); res.json({ data: await templateById(req, template.id), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.post("/api/voice/service-templates/:templateId/duplicate", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); const source = await templateById(req, req.params.templateId); const owner = voiceServiceOwner(req); const name = String(req.body.name || `${source.name} — copy`).trim(); const id = newId(); await db().execute("INSERT INTO voice_service_templates (id, personal_workspace_id, church_id, organisation_id, created_by, name, service_type, description, default_theme) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", [id, owner.personal_workspace_id, owner.church_id, owner.organisation_id, req.user.id, name, source.service_type, source.description || null, source.default_theme || null]); for (const item of source.items) await db().execute("INSERT INTO voice_service_template_items (id, template_id, sequence_no, item_type, title, source_id, content_json, duration_minutes, audience_visible, operator_only) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [newId(), id, item.sequence_no, item.item_type, item.title, item.source_id || null, jsonColumn(item.content_json, {}), item.duration_minutes, item.audience_visible, item.operator_only]); res.status(201).json({ data: await templateById(req, id), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.delete("/api/voice/service-templates/:templateId", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); const template = await templateById(req, req.params.templateId); await db().execute("UPDATE voice_service_templates SET status = 'archived' WHERE id = ?", [template.id]); res.json({ data: { id: template.id, archived: true }, error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.get("/api/voice/service-templates", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "read"); const scope = voiceServiceScope(req, "t"); const [rows] = await db().execute(`SELECT t.*, COUNT(i.id) AS item_count FROM voice_service_templates t LEFT JOIN voice_service_template_items i ON i.template_id = t.id WHERE t.status = 'active' AND ${scope.sql} GROUP BY t.id ORDER BY t.name`, scope.params); res.json({ data: rows, error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });
app.post("/api/voice/service-templates", requireAuth, async (req, res) => { try { await requireVoiceSongsAccess(req, "write"); const owner = voiceServiceOwner(req); const name = String(req.body.name || "").trim(); if (!name) throw Object.assign(new Error("Template name is required"), { status: 400 }); const id = newId(); await db().execute("INSERT INTO voice_service_templates (id, personal_workspace_id, church_id, organisation_id, created_by, name, service_type, description, default_theme) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", [id, owner.personal_workspace_id, owner.church_id, owner.organisation_id, req.user.id, name, req.body.service_type || "worship", req.body.description || null, req.body.default_theme || null]); res.status(201).json({ data: await templateById(req, id), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); } });

// ── Shema Voice media library ─────────────────────────────────────────────
const VOICE_MEDIA_TYPES = new Set(["image", "video", "audio", "youtube", "livestream", "slide", "countdown", "background", "presentation", "external"]);
const VOICE_MEDIA_MIMES = new Map([
  ["image/jpeg", "image"], ["image/png", "image"], ["image/webp", "image"], ["image/gif", "image"],
  ["video/mp4", "video"], ["video/webm", "video"],
  ["audio/mpeg", "audio"], ["audio/wav", "audio"], ["audio/x-wav", "audio"], ["audio/aac", "audio"], ["audio/ogg", "audio"], ["audio/mp4", "audio"],
]);

function voiceMediaScope(req, alias = "m") { return voiceSongScope(req, alias); }
function voiceFolderScope(req, alias = "f") { const workspace = req.user?.active_workspace; if (!workspace || workspace.type === "platform") throw Object.assign(new Error("Select a Shema Voice or church workspace"), { status: 403, code: "VOICE_WORKSPACE_REQUIRED" }); if (workspace.type === "personal_voice") return { sql: `${alias}.personal_workspace_id = ?`, params: [workspace.personal_workspace_id] }; if (workspace.type === "organisation") return { sql: `(${alias}.organisation_id = ? OR ${alias}.church_id IN (SELECT id FROM churches WHERE org_id = ?))`, params: [workspace.organisation_id, workspace.organisation_id] }; return { sql: `${alias}.church_id = ?`, params: [workspace.church_id] }; }
function voiceMediaOwner(req) { return voiceSongOwner(req); }
function normalizeMediaTags(value) { if (Array.isArray(value)) return value.map(item => String(item).trim()).filter(Boolean); return String(value || "").split(",").map(item => item.trim()).filter(Boolean); }
function safeExternalMediaUrl(value) {
  if (!value) return null;
  let parsed;
  try { parsed = new URL(String(value)); } catch { throw Object.assign(new Error("Enter a valid media URL"), { status: 400 }); }
  if (parsed.protocol !== "https:") throw Object.assign(new Error("External media must use HTTPS"), { status: 400 });
  return parsed.toString();
}
function normalizeMediaPayload(input = {}) {
  const mediaType = String(input.media_type || input.type || "external").toLowerCase();
  if (!VOICE_MEDIA_TYPES.has(mediaType)) throw Object.assign(new Error("Unsupported media type"), { status: 400 });
  const title = String(input.title || input.original_filename || "Untitled media").trim().slice(0, 255);
  if (!title) throw Object.assign(new Error("Media title is required"), { status: 400 });
  const sourceUrl = ["youtube", "livestream", "external"].includes(mediaType) ? safeExternalMediaUrl(input.source_url || input.sourceUrl) : null;
  return { title, description: String(input.description || "").trim() || null, media_type: mediaType, folder_id: String(input.folder_id || input.folderId || "").trim() || null, mime_type: String(input.mime_type || input.mimeType || "").trim() || null, file_size_bytes: Number(input.file_size_bytes || input.fileSizeBytes || 0) || null, width: Number(input.width || 0) || null, height: Number(input.height || 0) || null, duration_seconds: Number(input.duration_seconds || input.durationSeconds || 0) || null, source_url: sourceUrl, copyright_attribution: String(input.copyright_attribution || input.copyright || "").trim() || null, tags_json: JSON.stringify(normalizeMediaTags(input.tags_json ?? input.tags)), presentation_config: jsonColumn(input.presentation_config ?? input.presentationConfig, {}), original_filename: String(input.original_filename || input.file_name || "").trim().slice(0, 255) || null };
}
async function assertVoiceMediaFolder(req, folderId, owner) {
  if (!folderId) return null;
  const scope = owner.personal_workspace_id ? "personal_workspace_id = ?" : owner.organisation_id ? "organisation_id = ?" : "church_id = ?";
  const [rows] = await db().execute(`SELECT id FROM voice_media_folders WHERE id = ? AND status = 'active' AND ${scope} LIMIT 1`, [folderId, owner.personal_workspace_id || owner.organisation_id || owner.church_id]);
  if (!rows[0]) throw Object.assign(new Error("The selected media folder is not available in this workspace"), { status: 400 });
  return folderId;
}
async function createVoiceMediaAsset(req, payload, storage = {}) {
  const owner = voiceMediaOwner(req); const normalized = normalizeMediaPayload(payload); await assertVoiceMediaFolder(req, normalized.folder_id, owner); const id = newId();
  await db().execute(`INSERT INTO voice_media_assets (id, personal_workspace_id, church_id, organisation_id, folder_id, created_by, title, description, media_type, original_filename, storage_key, storage_url, mime_type, file_size_bytes, width, height, duration_seconds, thumbnail_url, source_url, copyright_attribution, tags_json, presentation_config) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [id, owner.personal_workspace_id, owner.church_id, owner.organisation_id, normalized.folder_id, req.user.id, normalized.title, normalized.description, normalized.media_type, normalized.original_filename, storage.storage_key || null, storage.storage_url || null, normalized.mime_type, normalized.file_size_bytes, normalized.width, normalized.height, normalized.duration_seconds, storage.thumbnail_url || null, normalized.source_url, normalized.copyright_attribution, normalized.tags_json, normalized.presentation_config]);
  const [rows] = await db().execute("SELECT * FROM voice_media_assets WHERE id = ?", [id]); return normalizeRow({ ...rows[0], tags_json: parseJsonColumn(rows[0]?.tags_json, []), presentation_config: parseJsonColumn(rows[0]?.presentation_config, {}) });
}

app.get("/api/voice/media", requireAuth, async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "read"); const scope = voiceMediaScope(req, "m"); const clauses = [`m.status = 'active'`, scope.sql]; const params = [...scope.params]; const search = String(req.query.search || "").trim();
    if (search) { const like = `%${search}%`; clauses.push("(m.title LIKE ? OR m.description LIKE ? OR m.original_filename LIKE ? OR m.tags_json LIKE ?)"); params.push(like, like, like, like); }
    if (req.query.type) { clauses.push("m.media_type = ?"); params.push(String(req.query.type)); }
    if (req.query.folder_id) { clauses.push("m.folder_id = ?"); params.push(String(req.query.folder_id)); }
    if (String(req.query.favourite || "") === "true") clauses.push("m.is_favourite = 1");
    const sortMap = { newest: "m.created_at DESC", oldest: "m.created_at ASC", title: "m.title ASC", size: "m.file_size_bytes DESC" }; const order = sortMap[String(req.query.sort || "newest")] || sortMap.newest; const page = Math.max(1, Number(req.query.page || 1)); const pageSize = Math.min(100, Math.max(1, Number(req.query.page_size || 24))); const where = clauses.join(" AND ");
    const [countRows] = await db().execute(`SELECT COUNT(*) AS total FROM voice_media_assets m WHERE ${where}`, params); const [statsRows] = await db().execute(`SELECT COUNT(*) AS total, SUM(media_type = 'image') AS images, SUM(media_type = 'video') AS videos, COALESCE(SUM(file_size_bytes), 0) AS bytes FROM voice_media_assets m WHERE ${where}`, params); const [rows] = await db().execute(`SELECT m.* FROM voice_media_assets m WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`, [...params, pageSize, (page - 1) * pageSize]);
    res.json({ data: rows.map(row => normalizeRow({ ...row, is_global: Boolean(row.is_global), is_favourite: Boolean(row.is_favourite), tags_json: parseJsonColumn(row.tags_json, []), presentation_config: parseJsonColumn(row.presentation_config, {}), storage_url: row.storage_url || (row.storage_key ? `/api/voice/media/${row.id}/file` : null) })), page, page_size: pageSize, total: Number(countRows[0]?.total || 0), stats: { total: Number(statsRows[0]?.total || 0), images: Number(statsRows[0]?.images || 0), videos: Number(statsRows[0]?.videos || 0), bytes: Number(statsRows[0]?.bytes || 0) }, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.get("/api/voice/media/folders", requireAuth, async (req, res) => {
  try { await requireVoiceSongsAccess(req, "read"); const scope = voiceFolderScope(req, "f"); const [rows] = await db().execute(`SELECT f.*, COUNT(m.id) AS media_count FROM voice_media_folders f LEFT JOIN voice_media_assets m ON m.folder_id = f.id AND m.status = 'active' WHERE f.status = 'active' AND ${scope.sql} GROUP BY f.id ORDER BY f.name`, scope.params); res.json({ data: rows, error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/media/folders", requireAuth, async (req, res) => {
  try { await requireVoiceSongsAccess(req, "write"); const owner = voiceMediaOwner(req); const name = String(req.body.name || "").trim(); if (!name) return res.status(400).json({ error: "Folder name is required" }); await assertVoiceMediaFolder(req, req.body.parent_id, owner); const id = newId(); await db().execute("INSERT INTO voice_media_folders (id, personal_workspace_id, church_id, organisation_id, parent_id, created_by, name) VALUES (?, ?, ?, ?, ?, ?, ?)", [id, owner.personal_workspace_id, owner.church_id, owner.organisation_id, req.body.parent_id || null, req.user.id, name.slice(0, 255)]); const [rows] = await db().execute("SELECT * FROM voice_media_folders WHERE id = ?", [id]); res.status(201).json({ data: rows[0], error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/media", requireAuth, async (req, res) => {
  try { await requireVoiceSongsAccess(req, "write"); const media = await createVoiceMediaAsset(req, req.body); res.status(201).json({ data: media, error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/media/upload", requireAuth, express.raw({ type: ["image/*", "video/*", "audio/*", "application/octet-stream"], limit: process.env.VOICE_MEDIA_MAX_UPLOAD || "500mb" }), async (req, res) => {
  try {
    await requireVoiceSongsAccess(req, "write"); if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: "The uploaded media file is empty" }); const mimeType = String(req.headers["content-type"] || "application/octet-stream").split(";")[0].toLowerCase(); const mediaType = VOICE_MEDIA_MIMES.get(mimeType); if (!mediaType) return res.status(400).json({ error: "This file type is not supported for Shema Voice media" }); const maxBytes = Number(process.env.VOICE_MEDIA_MAX_BYTES || 524288000); if (req.body.length > maxBytes) return res.status(413).json({ error: "The file exceeds the workspace upload limit" }); const id = newId(); const owner = voiceMediaOwner(req); const fileName = safeMediaFileName(req.headers["x-file-name"], mimeType); await assertVoiceMediaFolder(req, req.headers["x-folder-id"], owner); const scopeKey = owner.personal_workspace_id ? `personal/${owner.personal_workspace_id}` : owner.organisation_id ? `organisations/${owner.organisation_id}` : `churches/${owner.church_id}`; const folder = path.join(MEDIA_ROOT, "voice", scopeKey); await fs.mkdir(folder, { recursive: true }); const storageName = `${id}-${fileName}`; const storageKey = `voice/${scopeKey}/${storageName}`; await fs.writeFile(path.join(folder, storageName), req.body); const media = await createVoiceMediaAsset(req, { title: req.headers["x-media-title"] || fileName, media_type: mediaType, original_filename: fileName, mime_type: mimeType, file_size_bytes: req.body.length, width: req.headers["x-width"], height: req.headers["x-height"], duration_seconds: req.headers["x-duration-seconds"], folder_id: req.headers["x-folder-id"] || null, copyright_attribution: req.headers["x-copyright-attribution"] || null, tags: req.headers["x-tags"] || "" }, { storage_key: storageKey, storage_url: `/api/voice/media/${id}/file` }); res.status(201).json({ data: media, error: null });
  } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.get("/api/voice/media/:mediaId", requireAuth, async (req, res) => {
  try { await requireVoiceSongsAccess(req, "read"); const scope = voiceMediaScope(req, "m"); const [rows] = await db().execute(`SELECT m.* FROM voice_media_assets m WHERE m.id = ? AND m.status = 'active' AND ${scope.sql} LIMIT 1`, [req.params.mediaId, ...scope.params]); if (!rows[0]) return res.status(404).json({ error: "Media not found" }); res.json({ data: normalizeRow({ ...rows[0], tags_json: parseJsonColumn(rows[0].tags_json, []), presentation_config: parseJsonColumn(rows[0].presentation_config, {}), storage_url: rows[0].storage_url || (rows[0].storage_key ? `/api/voice/media/${rows[0].id}/file` : null) }), error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.get("/api/voice/media/:mediaId/file", requireAuth, async (req, res) => {
  try { await requireVoiceSongsAccess(req, "read"); const scope = voiceMediaScope(req, "m"); const [rows] = await db().execute(`SELECT m.* FROM voice_media_assets m WHERE m.id = ? AND m.status = 'active' AND ${scope.sql} LIMIT 1`, [req.params.mediaId, ...scope.params]); const media = rows[0]; if (!media?.storage_key) return res.status(404).json({ error: "Media file is unavailable" }); const filePath = path.resolve(MEDIA_ROOT, media.storage_key.replace(/^voice[\\/]/, "voice/")); const root = path.resolve(MEDIA_ROOT); if (!filePath.startsWith(`${root}${path.sep}`) || !(await fs.stat(filePath).catch(() => null))) return res.status(404).json({ error: "Media file is unavailable" }); res.type(media.mime_type || "application/octet-stream").set("Content-Disposition", "inline").sendFile(filePath); } catch (error) { res.status(error.status || 404).json({ error: error.message }); }
});

app.put("/api/voice/media/:mediaId", requireAuth, async (req, res) => {
  try { await requireVoiceSongsAccess(req, "write"); const scope = voiceMediaScope(req, "m"); const [rows] = await db().execute(`SELECT m.* FROM voice_media_assets m WHERE m.id = ? AND m.status = 'active' AND m.is_global = 0 AND ${scope.sql} LIMIT 1`, [req.params.mediaId, ...scope.params]); if (!rows[0]) return res.status(404).json({ error: "Media not found or cannot be edited" }); const input = normalizeMediaPayload({ ...rows[0], ...req.body, media_type: rows[0].media_type }); await db().execute("UPDATE voice_media_assets SET title = ?, description = ?, folder_id = ?, copyright_attribution = ?, tags_json = ?, presentation_config = ?, source_url = ? WHERE id = ?", [input.title, input.description, input.folder_id, input.copyright_attribution, input.tags_json, input.presentation_config, input.source_url, req.params.mediaId]); res.json({ data: { id: req.params.mediaId }, error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.delete("/api/voice/media/:mediaId", requireAuth, async (req, res) => {
  try { await requireVoiceSongsAccess(req, "write"); const scope = voiceMediaScope(req, "m"); const [rows] = await db().execute(`SELECT m.* FROM voice_media_assets m WHERE m.id = ? AND m.status = 'active' AND m.is_global = 0 AND ${scope.sql} LIMIT 1`, [req.params.mediaId, ...scope.params]); if (!rows[0]) return res.status(404).json({ error: "Media not found or cannot be archived" }); await db().execute("UPDATE voice_media_assets SET status = 'archived' WHERE id = ?", [req.params.mediaId]); res.json({ data: { id: req.params.mediaId, status: "archived" }, error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/voice/media/:mediaId/favourite", requireAuth, async (req, res) => {
  try { await requireVoiceSongsAccess(req, "write"); const scope = voiceMediaScope(req, "m"); const [rows] = await db().execute(`SELECT id, is_favourite FROM voice_media_assets m WHERE id = ? AND status = 'active' AND ${scope.sql} LIMIT 1`, [req.params.mediaId, ...scope.params]); if (!rows[0]) return res.status(404).json({ error: "Media not found" }); const next = rows[0].is_favourite ? 0 : 1; await db().execute("UPDATE voice_media_assets SET is_favourite = ? WHERE id = ?", [next, req.params.mediaId]); res.json({ data: { is_favourite: Boolean(next) }, error: null }); } catch (error) { res.status(error.status || 400).json({ error: error.message, code: error.code }); }
});

app.post("/api/data/:table", async (req, res) => {
  const table = req.params.table;
  if (!TABLE_COLUMNS[table])
    return res.status(404).json({ error: "Unknown table" });
  const user = await (async () => {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) return null;
    try {
      const authenticated = await authUserFromRequest(req);
      return authenticated
        ? await applyWorkspaceContext(req, authenticated)
        : null;
    } catch {
      return null;
    }
  })();
  req.user = user;
  try {
    const operation = req.body.operation || "select";
    if (operation !== "select" && !user)
      return res.status(401).json({ error: "Authentication required" });
    const requiredPermission = permissionFor(table, operation, user);
    if (
      requiredPermission &&
      !(await hasPermission(user, requiredPermission))
    ) {
      return res
        .status(403)
        .json({ error: `Permission required: ${requiredPermission}` });
    }
    if (operation === "select") {
      const count = req.body.head
        ? await countRows(req, table, req.body)
        : undefined;
      const data = req.body.head ? null : await queryRows(req, table, req.body);
      return res.json({ data, count, error: null });
    }
    if (operation === "insert")
      return res
        .status(201)
        .json({ data: await insertRows(req, table, req.body), error: null });
    if (operation === "update")
      return res.json({
        data: await updateRows(req, table, req.body),
        error: null,
      });
    if (operation === "delete")
      return res.json({
        data: await deleteRows(req, table, req.body),
        error: null,
      });
    if (operation === "upsert")
      return res.json({
        data: await upsertRows(req, table, req.body),
        error: null,
      });
    return res.status(400).json({ error: "Unsupported data operation" });
  } catch (error) {
    res
      .status(error.status || 400)
      .json({ error: error.message, code: error.code });
  }
});

// cPanel/Passenger supplies PORT for managed Node applications. Keep API_PORT
// as the local-development fallback used by MAMP and the desktop workflow.
function validateRuntimeConfiguration() {
  if (process.env.NODE_ENV !== "production") return;
  const required = [
    "MYSQL_HOST",
    "MYSQL_DATABASE",
    "MYSQL_USER",
    "MYSQL_PASSWORD",
    "JWT_SECRET",
    "PUBLIC_APP_URL",
    "CORS_ORIGINS",
  ];
  const missing = required.filter(
    (name) => !String(process.env[name] || "").trim(),
  );
  if (missing.length)
    throw new Error(
      `Missing required production environment variables: ${missing.join(", ")}`,
    );
  if (process.env.JWT_SECRET === "change-this-local-secret-before-deployment")
    throw new Error("JWT_SECRET must be replaced before production startup");
  if (String(process.env.MYSQL_CREATE_DATABASE || "").toLowerCase() === "true")
    throw new Error(
      "MYSQL_CREATE_DATABASE must be false in production; provision the database separately",
    );
}
const port = Number(process.env.PORT || process.env.API_PORT || 4000);
try {
  validateRuntimeConfiguration();
} catch (error) {
  console.error(`Unable to start Shema MySQL API: ${error.message}`);
  process.exit(1);
}
initDatabase()
  .then(() =>
    app.listen(port, () => {
      console.log(`Shema MySQL API listening on http://localhost:${port}`);
      const notificationWorker = setInterval(
        () =>
          processNotificationOutbox().catch((error) =>
            console.warn("Notification outbox worker:", error.message),
          ),
        60_000,
      );
      notificationWorker.unref?.();
    }),
  )
  .catch((error) => {
    console.error("Unable to start Shema MySQL API:", error);
    process.exit(1);
  });
