export interface ImageFolder {
  id: string;
  name: string;
  room_code: string;
  description: string;
  image_count: number;
  cover_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface RoomImage {
  id: string;
  folder_id: string;
  display_name: string;
  filename: string;
  relative_path: string;
  mime_type: string;
  size_bytes: number;
  sort_order: number;
  url: string;
  created_at: string;
}

export interface ContentTemplate {
  id: string;
  title: string;
  category: string;
  body: string;
  folder_id: string | null;
  image_ids: string[];
  source_type: string;
  folder: { id: string; name: string; room_code: string } | null;
  images: RoomImage[];
  created_at: string;
  updated_at: string;
}

export interface FbGroup {
  id: string;
  name: string;
  url: string;
  group_identifier: string;
  target_type: string;
  area: string;
  room_type: string;
  target_audience: string;
  notes: string;
  is_favorite: number;
  post_status: 'chua_dang' | 'da_dang' | 'cho_duyet' | 'loi';
  last_posted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ConnectedPage {
  page_id: string;
  name: string;
  category: string;
  tasks: string[];
  can_publish: boolean;
  synced_at: string;
}

export interface Campaign {
  id: string;
  name: string;
  status: 'draft' | 'running' | 'paused' | 'completed' | 'completed_with_errors';
  mode: 'assisted_manual' | 'meta_api' | 'auto_detect';
  delay_seconds: number;
  scheduled_at: string | null;
  total_items: number;
  success_count: number;
  failed_count: number;
  pending_approval_count: number;
  skipped_count: number;
  created_at: string;
  updated_at: string;
}

export interface CampaignItem {
  id: string;
  campaign_id: string;
  campaign_name?: string;
  group_id: string | null;
  target_name: string;
  target_url: string;
  target_type: 'group' | 'page';
  page_id: string;
  content_id: string | null;
  content_title: string;
  content_body: string;
  folder_id: string | null;
  image_ids: string[];
  images?: RoomImage[];
  posting_method: 'meta_graph_api' | 'assisted_manual';
  status: 'queued' | 'processing' | 'awaiting_user_action' | 'success' | 'pending_approval' | 'failed' | 'skipped';
  post_url: string;
  meta_post_id: string;
  error_message: string;
  retry_count: number;
  sort_order: number;
  executed_at: string | null;
  created_at: string;
  updated_at: string;
}
