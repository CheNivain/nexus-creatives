import type {
  Business,
  Customer,
  FileInfo,
  Plan,
  Role,
  User,
} from "@/lib/types";
import type {
  Approval,
  ArtworkVersion,
  CreativeRequest,
  RequestEvent,
} from "@/lib/workflow";
import type { FinanceState } from "./finance";
export type Profile = User & {
  verified_at?: string;
  identity?: { provider: "email" | "google" | "apple"; subject: string };
  password: string;
  recovery: string;
  created_at: string;
};
export type Member = {
  business_id: string;
  user_id: string;
  role: "owner" | "designer" | "production";
  created_at: string;
};
export type Invitation = {
  id: string;
  business_id: string;
  role: Member["role"];
  email: string;
  token_hash: string;
  expires_at: string;
  created_at: string;
};
export type Job = {
  request: CreativeRequest;
  versions: ArtworkVersion[];
  approvals: (Approval & { via?: "link" | "pin" | "account" })[];
  events: RequestEvent[];
  attachments: FileInfo[];
  guestSessionHash?: string | null;
  guestHash: string | null;
  guestPin?: string | null;
  expires: string;
};
export type Notice = {
  id: string;
  business_id: string;
  user_id: string;
  title: string;
  body: string;
  request_id: string | null;
  href: string;
  created_at: string;
  read_at: string | null;
};
export type State = {
  profiles: Profile[];
  businesses: Business[];
  members: Member[];
  invitations: Invitation[];
  customers: Customer[];
  jobs: Job[];
  files: (FileInfo & { business_id: string; created_at: string })[];
  plans: Plan[];
  config: { trial_days: number; auto_approve: boolean; max_file_mb: number };
  audit: {
    id: string;
    user_id: string | null;
    business_id: string | null;
    action: string;
    details: object;
    created_at: string;
  }[];
  sessions: {
    user_id: string;
    hash: string;
    expires: string;
    verified?: boolean;
  }[];
  notifications: Notice[];
  finance: FinanceState;
};
export type Context = {
  user: User | null;
  businessId: string | null;
  role: Role | null;
  origin: string;
  guestSession?: string;
  ip: string;
};
