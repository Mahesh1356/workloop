
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "activity_log": {
                  Row: {
                    "action": string,"actor_detail": string | null,"actor_id": string | null,"actor_label": string | null,"after": Json | null,"before": Json | null,"created_at": string,"entity_id": string | null,"entity_type": string,"id": string,"ip_hash": string | null,"project_id": string | null,"space_id": string | null,"summary": string | null,"work_item_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_detail"?: string | null,"actor_id"?: string | null,"actor_label"?: string | null,"after"?: Json | null,"before"?: Json | null,"created_at"?: string,"entity_id"?: string | null,"entity_type": string,"id"?: string,"ip_hash"?: string | null,"project_id"?: string | null,"space_id"?: string | null,"summary"?: string | null,"work_item_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_detail"?: string | null,"actor_id"?: string | null,"actor_label"?: string | null,"after"?: Json | null,"before"?: Json | null,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string,"id"?: string,"ip_hash"?: string | null,"project_id"?: string | null,"space_id"?: string | null,"summary"?: string | null,"work_item_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"analytics_filters": {
                  Row: {
                    "created_at": string,"filter": Json,"id": string,"name": string,"owner_id": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"filter"?: Json,"id"?: string,"name": string,"owner_id"?: string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"filter"?: Json,"id"?: string,"name"?: string,"owner_id"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "analytics_filters_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"app_handoff_codes": {
                  Row: {
                    "aal": string,"app_session_id": string,"code_hash": string,"created_at": string,"doc_id": string,"expires_at": string,"next_path": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aal": string,"app_session_id": string,"code_hash": string,"created_at"?: string,"doc_id": string,"expires_at": string,"next_path": string,"user_id": string
                  }
                  Update: {
                    "aal"?: string,"app_session_id"?: string,"code_hash"?: string,"created_at"?: string,"doc_id"?: string,"expires_at"?: string,"next_path"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "app_handoff_codes_app_session_id_fkey"
      columns: ["app_session_id"]
isOneToOne: false
      referencedRelation: "app_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "app_handoff_codes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"app_outbox": {
                  Row: {
                    "attempts": number,"created_at": string,"id": string,"kind": string,"last_error": string | null,"next_attempt_at": string,"payload": Json,"provider": string,"sent_at": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"id"?: string,"kind": string,"last_error"?: string | null,"next_attempt_at"?: string,"payload": Json,"provider": string,"sent_at"?: string | null,"status"?: string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"id"?: string,"kind"?: string,"last_error"?: string | null,"next_attempt_at"?: string,"payload"?: Json,"provider"?: string,"sent_at"?: string | null,"status"?: string
                  }
                  Relationships: [
                    
                  ]
                },"app_sessions": {
                  Row: {
                    "app_version": string | null,"auth_session_id": string,"created_at": string,"device_name": string,"id": string,"last_used_at": string,"platform": string,"push_token": string | null,"push_token_updated_at": string | null,"revoked_at": string | null,"revoked_reason": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "app_version"?: string | null,"auth_session_id": string,"created_at"?: string,"device_name": string,"id"?: string,"last_used_at"?: string,"platform": string,"push_token"?: string | null,"push_token_updated_at"?: string | null,"revoked_at"?: string | null,"revoked_reason"?: string | null,"user_id": string
                  }
                  Update: {
                    "app_version"?: string | null,"auth_session_id"?: string,"created_at"?: string,"device_name"?: string,"id"?: string,"last_used_at"?: string,"platform"?: string,"push_token"?: string | null,"push_token_updated_at"?: string | null,"revoked_at"?: string | null,"revoked_reason"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "app_sessions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"app_web_sessions": {
                  Row: {
                    "aal": string,"app_session_id": string,"auth_session_id": string,"created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aal": string,"app_session_id": string,"auth_session_id": string,"created_at"?: string,"user_id": string
                  }
                  Update: {
                    "aal"?: string,"app_session_id"?: string,"auth_session_id"?: string,"created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "app_web_sessions_app_session_id_fkey"
      columns: ["app_session_id"]
isOneToOne: false
      referencedRelation: "app_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "app_web_sessions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"attachment_links": {
                  Row: {
                    "attachment_id": string,"created_at": string,"created_by": string | null,"doc_id": string | null,"id": string,"work_item_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attachment_id": string,"created_at"?: string,"created_by"?: string | null,"doc_id"?: string | null,"id"?: string,"work_item_id"?: string | null
                  }
                  Update: {
                    "attachment_id"?: string,"created_at"?: string,"created_by"?: string | null,"doc_id"?: string | null,"id"?: string,"work_item_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "attachment_links_attachment_id_fkey"
      columns: ["attachment_id"]
isOneToOne: false
      referencedRelation: "attachments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachment_links_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "attachment_links_doc_id_fkey"
      columns: ["doc_id"]
isOneToOne: false
      referencedRelation: "docs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachment_links_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachment_links_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachment_links_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    }
                  ]
                },"attachments": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"deleted_by": string | null,"doc_id": string | null,"file_name": string,"file_path": string,"height": number | null,"id": string,"mime": string,"note": string | null,"size": number,"status": string,"thumb_path": string | null,"updated_at": string,"uploaded_by": string | null,"version": number,"width": number | null,"work_item_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"deleted_by"?: string | null,"doc_id"?: string | null,"file_name": string,"file_path": string,"height"?: number | null,"id"?: string,"mime": string,"note"?: string | null,"size": number,"status"?: string,"thumb_path"?: string | null,"updated_at"?: string,"uploaded_by"?: string | null,"version"?: number,"width"?: number | null,"work_item_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"deleted_by"?: string | null,"doc_id"?: string | null,"file_name"?: string,"file_path"?: string,"height"?: number | null,"id"?: string,"mime"?: string,"note"?: string | null,"size"?: number,"status"?: string,"thumb_path"?: string | null,"updated_at"?: string,"uploaded_by"?: string | null,"version"?: number,"width"?: number | null,"work_item_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "attachments_deleted_by_fkey"
      columns: ["deleted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "attachments_doc_id_fkey"
      columns: ["doc_id"]
isOneToOne: false
      referencedRelation: "docs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachments_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "attachments_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachments_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachments_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    }
                  ]
                },"automation_approvals": {
                  Row: {
                    "answered_at": string | null,"answered_by": string | null,"assignee_id": string | null,"created_at": string,"expires_at": string | null,"id": string,"item_id": string | null,"node_id": string,"note": string | null,"project_id": string,"question": string,"rule_id": string,"run_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answered_at"?: string | null,"answered_by"?: string | null,"assignee_id"?: string | null,"created_at"?: string,"expires_at"?: string | null,"id"?: string,"item_id"?: string | null,"node_id": string,"note"?: string | null,"project_id": string,"question": string,"rule_id": string,"run_id": string,"status"?: string
                  }
                  Update: {
                    "answered_at"?: string | null,"answered_by"?: string | null,"assignee_id"?: string | null,"created_at"?: string,"expires_at"?: string | null,"id"?: string,"item_id"?: string | null,"node_id"?: string,"note"?: string | null,"project_id"?: string,"question"?: string,"rule_id"?: string,"run_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "automation_approvals_answered_by_fkey"
      columns: ["answered_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "automation_approvals_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "automation_approvals_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_approvals_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_approvals_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_approvals_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_approvals_rule_id_fkey"
      columns: ["rule_id"]
isOneToOne: false
      referencedRelation: "automation_rules"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_approvals_run_id_fkey"
      columns: ["run_id"]
isOneToOne: false
      referencedRelation: "automation_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"automation_events": {
                  Row: {
                    "actor_id": string | null,"actor_kind": string,"attempts": number,"claimed_until": string | null,"created_at": string,"data": Json,"id": string,"item_id": string | null,"kind": string,"processed_at": string | null,"project_id": string,"rule_id": string | null,"run_id": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"actor_kind"?: string,"attempts"?: number,"claimed_until"?: string | null,"created_at"?: string,"data"?: Json,"id"?: string,"item_id"?: string | null,"kind": string,"processed_at"?: string | null,"project_id": string,"rule_id"?: string | null,"run_id"?: string | null,"status"?: string
                  }
                  Update: {
                    "actor_id"?: string | null,"actor_kind"?: string,"attempts"?: number,"claimed_until"?: string | null,"created_at"?: string,"data"?: Json,"id"?: string,"item_id"?: string | null,"kind"?: string,"processed_at"?: string | null,"project_id"?: string,"rule_id"?: string | null,"run_id"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "automation_events_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_events_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_events_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_events_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"automation_fired": {
                  Row: {
                    "created_at": string,"item_id": string,"rule_id": string,"slot": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"item_id"?: string,"rule_id": string,"slot": string
                  }
                  Update: {
                    "created_at"?: string,"item_id"?: string,"rule_id"?: string,"slot"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "automation_fired_rule_id_fkey"
      columns: ["rule_id"]
isOneToOne: false
      referencedRelation: "automation_rules"
      referencedColumns: ["id"]
    }
                  ]
                },"automation_rules": {
                  Row: {
                    "busy_notified_at": string | null,"created_at": string,"created_by": string | null,"description": string,"draft_at": string | null,"draft_by": string | null,"draft_graph": Json | null,"enabled": boolean,"graph": Json,"health": string,"health_detail": Json | null,"id": string,"last_run_at": string | null,"loop_notified_at": string | null,"made_by_ai": boolean,"name": string,"project_id": string,"rr_counter": number,"template_key": string | null,"trigger_kind": string,"updated_at": string,"updated_by": string | null,"version": number,"webhook_token_hash": string | null,"webhook_token_prefix": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "busy_notified_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string,"draft_at"?: string | null,"draft_by"?: string | null,"draft_graph"?: Json | null,"enabled"?: boolean,"graph": Json,"health"?: string,"health_detail"?: Json | null,"id"?: string,"last_run_at"?: string | null,"loop_notified_at"?: string | null,"made_by_ai"?: boolean,"name": string,"project_id": string,"rr_counter"?: number,"template_key"?: string | null,"trigger_kind": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"webhook_token_hash"?: string | null,"webhook_token_prefix"?: string | null
                  }
                  Update: {
                    "busy_notified_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string,"draft_at"?: string | null,"draft_by"?: string | null,"draft_graph"?: Json | null,"enabled"?: boolean,"graph"?: Json,"health"?: string,"health_detail"?: Json | null,"id"?: string,"last_run_at"?: string | null,"loop_notified_at"?: string | null,"made_by_ai"?: boolean,"name"?: string,"project_id"?: string,"rr_counter"?: number,"template_key"?: string | null,"trigger_kind"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"webhook_token_hash"?: string | null,"webhook_token_prefix"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "automation_rules_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "automation_rules_draft_by_fkey"
      columns: ["draft_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "automation_rules_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_rules_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"automation_run_steps": {
                  Row: {
                    "created_at": string,"error": string | null,"id": string,"ms": number,"node_id": string,"node_type": string,"run_id": string,"status": string,"summary": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"error"?: string | null,"id"?: string,"ms"?: number,"node_id": string,"node_type": string,"run_id": string,"status": string,"summary"?: string
                  }
                  Update: {
                    "created_at"?: string,"error"?: string | null,"id"?: string,"ms"?: number,"node_id"?: string,"node_type"?: string,"run_id"?: string,"status"?: string,"summary"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "automation_run_steps_run_id_fkey"
      columns: ["run_id"]
isOneToOne: false
      referencedRelation: "automation_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"automation_runs": {
                  Row: {
                    "attempts": number,"chain": Json,"context": Json,"created_at": string,"current_node": string | null,"error": string | null,"event_id": string | null,"finished_at": string | null,"graph": Json,"id": string,"item_id": string | null,"next_attempt_at": string,"project_id": string,"rule_id": string,"rule_version": number,"source": string,"started_at": string | null,"started_by": string | null,"status": string,"trigger": Json,"wait_kind": string | null,"wait_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"chain"?: Json,"context"?: Json,"created_at"?: string,"current_node"?: string | null,"error"?: string | null,"event_id"?: string | null,"finished_at"?: string | null,"graph": Json,"id"?: string,"item_id"?: string | null,"next_attempt_at"?: string,"project_id": string,"rule_id": string,"rule_version"?: number,"source"?: string,"started_at"?: string | null,"started_by"?: string | null,"status"?: string,"trigger"?: Json,"wait_kind"?: string | null,"wait_until"?: string | null
                  }
                  Update: {
                    "attempts"?: number,"chain"?: Json,"context"?: Json,"created_at"?: string,"current_node"?: string | null,"error"?: string | null,"event_id"?: string | null,"finished_at"?: string | null,"graph"?: Json,"id"?: string,"item_id"?: string | null,"next_attempt_at"?: string,"project_id"?: string,"rule_id"?: string,"rule_version"?: number,"source"?: string,"started_at"?: string | null,"started_by"?: string | null,"status"?: string,"trigger"?: Json,"wait_kind"?: string | null,"wait_until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "automation_runs_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_runs_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_runs_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_runs_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_runs_rule_id_fkey"
      columns: ["rule_id"]
isOneToOne: false
      referencedRelation: "automation_rules"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "automation_runs_started_by_fkey"
      columns: ["started_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"automation_templates": {
                  Row: {
                    "created_at": string,"created_by": string | null,"description": string,"graph": Json,"id": string,"name": string,"source_project_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"description"?: string,"graph": Json,"id"?: string,"name": string,"source_project_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"description"?: string,"graph"?: Json,"id"?: string,"name"?: string,"source_project_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "automation_templates_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "automation_templates_source_project_id_fkey"
      columns: ["source_project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"board_shares": {
                  Row: {
                    "board_id": string,"created_at": string,"target": string,"target_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "board_id": string,"created_at"?: string,"target": string,"target_id"?: string | null
                  }
                  Update: {
                    "board_id"?: string,"created_at"?: string,"target"?: string,"target_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "board_shares_board_id_fkey"
      columns: ["board_id"]
isOneToOne: false
      referencedRelation: "boards"
      referencedColumns: ["id"]
    }
                  ]
                },"boards": {
                  Row: {
                    "columns": Json | null,"created_at": string,"id": string,"name": string,"owner_id": string,"project_id": string | null,"swimlane": string,"updated_at": string,"version": number,"wql": string
                  }
                  ComputedFields: never
                  Insert: {
                    "columns"?: Json | null,"created_at"?: string,"id"?: string,"name": string,"owner_id"?: string,"project_id"?: string | null,"swimlane"?: string,"updated_at"?: string,"version"?: number,"wql"?: string
                  }
                  Update: {
                    "columns"?: Json | null,"created_at"?: string,"id"?: string,"name"?: string,"owner_id"?: string,"project_id"?: string | null,"swimlane"?: string,"updated_at"?: string,"version"?: number,"wql"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "boards_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "boards_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"capacity": {
                  Row: {
                    "created_at": string,"hours": number | null,"id": string,"points": number | null,"project_id": string,"sprint_id": string | null,"updated_at": string,"user_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"hours"?: number | null,"id"?: string,"points"?: number | null,"project_id": string,"sprint_id"?: string | null,"updated_at"?: string,"user_id": string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"hours"?: number | null,"id"?: string,"points"?: number | null,"project_id"?: string,"sprint_id"?: string | null,"updated_at"?: string,"user_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "capacity_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "capacity_sprint_id_fkey"
      columns: ["sprint_id"]
isOneToOne: false
      referencedRelation: "sprints"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "capacity_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"chat_app_secrets": {
                  Row: {
                    "provider": string,"sealed": string
                  }
                  ComputedFields: never
                  Insert: {
                    "provider": string,"sealed": string
                  }
                  Update: {
                    "provider"?: string,"sealed"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chat_app_secrets_provider_fkey"
      columns: ["provider"]
isOneToOne: true
      referencedRelation: "chat_apps"
      referencedColumns: ["provider"]
    }
                  ]
                },"chat_apps": {
                  Row: {
                    "config": Json,"created_at": string,"enabled": boolean,"last_event_at": string | null,"provider": string,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "config"?: Json,"created_at"?: string,"enabled"?: boolean,"last_event_at"?: string | null,"provider": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "config"?: Json,"created_at"?: string,"enabled"?: boolean,"last_event_at"?: string | null,"provider"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "chat_apps_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"chat_conversations": {
                  Row: {
                    "conversation_id": string,"kind": string,"last_seen_at": string,"name": string,"provider": string,"service_url": string,"tenant_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "conversation_id": string,"kind"?: string,"last_seen_at"?: string,"name"?: string,"provider": string,"service_url": string,"tenant_id"?: string | null
                  }
                  Update: {
                    "conversation_id"?: string,"kind"?: string,"last_seen_at"?: string,"name"?: string,"provider"?: string,"service_url"?: string,"tenant_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"comments": {
                  Row: {
                    "author_detail": string | null,"author_id": string | null,"author_label": string | null,"automation_rule_id": string | null,"body": Json,"body_text": string | null,"created_at": string,"deleted_at": string | null,"edited_at": string | null,"id": string,"parent_id": string | null,"reply_to_id": string | null,"updated_at": string,"version": number,"work_item_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_detail"?: string | null,"author_id"?: string | null,"author_label"?: string | null,"automation_rule_id"?: string | null,"body": Json,"body_text"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"edited_at"?: string | null,"id"?: string,"parent_id"?: string | null,"reply_to_id"?: string | null,"updated_at"?: string,"version"?: number,"work_item_id": string
                  }
                  Update: {
                    "author_detail"?: string | null,"author_id"?: string | null,"author_label"?: string | null,"automation_rule_id"?: string | null,"body"?: Json,"body_text"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"edited_at"?: string | null,"id"?: string,"parent_id"?: string | null,"reply_to_id"?: string | null,"updated_at"?: string,"version"?: number,"work_item_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "comments_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "comments_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_reply_to_id_fkey"
      columns: ["reply_to_id"]
isOneToOne: false
      referencedRelation: "comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    }
                  ]
                },"custom_field_values": {
                  Row: {
                    "created_at": string,"field_id": string,"updated_at": string,"value": Json | null,"version": number,"work_item_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"field_id": string,"updated_at"?: string,"value"?: Json | null,"version"?: number,"work_item_id": string
                  }
                  Update: {
                    "created_at"?: string,"field_id"?: string,"updated_at"?: string,"value"?: Json | null,"version"?: number,"work_item_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "custom_field_values_field_id_fkey"
      columns: ["field_id"]
isOneToOne: false
      referencedRelation: "custom_fields"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "custom_field_values_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "custom_field_values_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "custom_field_values_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    }
                  ]
                },"custom_fields": {
                  Row: {
                    "created_at": string,"id": string,"kind": Database["public"]['Enums']["field_kind"],"name": string,"options": Json,"position": number,"project_id": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["field_kind"],"name": string,"options"?: Json,"position"?: number,"project_id": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["field_kind"],"name"?: string,"options"?: Json,"position"?: number,"project_id"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "custom_fields_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"dashboard_prefs": {
                  Row: {
                    "current_id": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "current_id"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "current_id"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "dashboard_prefs_current_id_fkey"
      columns: ["current_id"]
isOneToOne: false
      referencedRelation: "dashboards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "dashboard_prefs_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"dashboard_shares": {
                  Row: {
                    "created_at": string,"dashboard_id": string,"target": string,"target_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"dashboard_id": string,"target": string,"target_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"dashboard_id"?: string,"target"?: string,"target_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "dashboard_shares_dashboard_id_fkey"
      columns: ["dashboard_id"]
isOneToOne: false
      referencedRelation: "dashboards"
      referencedColumns: ["id"]
    }
                  ]
                },"dashboards": {
                  Row: {
                    "created_at": string,"filter": Json,"id": string,"is_default": boolean,"name": string,"owner_id": string,"updated_at": string,"version": number,"widgets": Json
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"filter"?: Json,"id"?: string,"is_default"?: boolean,"name": string,"owner_id"?: string,"updated_at"?: string,"version"?: number,"widgets"?: Json
                  }
                  Update: {
                    "created_at"?: string,"filter"?: Json,"id"?: string,"is_default"?: boolean,"name"?: string,"owner_id"?: string,"updated_at"?: string,"version"?: number,"widgets"?: Json
                  }
                  Relationships: [
                    {
      foreignKeyName: "dashboards_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"doc_links": {
                  Row: {
                    "created_at": string,"created_by": string | null,"doc_id": string,"source": string,"work_item_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"doc_id": string,"source"?: string,"work_item_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"doc_id"?: string,"source"?: string,"work_item_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "doc_links_doc_id_fkey"
      columns: ["doc_id"]
isOneToOne: false
      referencedRelation: "docs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "doc_links_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "doc_links_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "doc_links_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    }
                  ]
                },"doc_versions": {
                  Row: {
                    "author_id": string | null,"content": Json | null,"created_at": string,"doc_id": string,"id": string,"name": string | null,"restored_from": string | null,"title": string,"updated_at": string,"ydoc_state": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"content"?: Json | null,"created_at"?: string,"doc_id": string,"id"?: string,"name"?: string | null,"restored_from"?: string | null,"title": string,"updated_at"?: string,"ydoc_state"?: string | null
                  }
                  Update: {
                    "author_id"?: string | null,"content"?: Json | null,"created_at"?: string,"doc_id"?: string,"id"?: string,"name"?: string | null,"restored_from"?: string | null,"title"?: string,"updated_at"?: string,"ydoc_state"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "doc_versions_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "doc_versions_doc_id_fkey"
      columns: ["doc_id"]
isOneToOne: false
      referencedRelation: "docs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "doc_versions_restored_from_fkey"
      columns: ["restored_from"]
isOneToOne: false
      referencedRelation: "doc_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"docs": {
                  Row: {
                    "content": Json | null,"content_text": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"icon": string | null,"id": string,"parent_id": string | null,"position": string,"public_enabled_at": string | null,"public_expires_at": string | null,"public_token_hash": string | null,"search_vector": unknown,"space_id": string,"title": string,"updated_at": string,"updated_by": string | null,"version": number,"ydoc_state": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "content"?: Json | null,"content_text"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"icon"?: string | null,"id"?: string,"parent_id"?: string | null,"position"?: string,"public_enabled_at"?: string | null,"public_expires_at"?: string | null,"public_token_hash"?: string | null,"search_vector"?: never,"space_id": string,"title"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"ydoc_state"?: string | null
                  }
                  Update: {
                    "content"?: Json | null,"content_text"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"icon"?: string | null,"id"?: string,"parent_id"?: string | null,"position"?: string,"public_enabled_at"?: string | null,"public_expires_at"?: string | null,"public_token_hash"?: string | null,"search_vector"?: never,"space_id"?: string,"title"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"ydoc_state"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "docs_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "docs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "docs_space_id_fkey"
      columns: ["space_id"]
isOneToOne: false
      referencedRelation: "spaces"
      referencedColumns: ["id"]
    }
                  ]
                },"due_reminders_sent": {
                  Row: {
                    "created_at": string,"due_date": string,"item_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"due_date": string,"item_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"due_date"?: string,"item_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "due_reminders_sent_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "due_reminders_sent_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "due_reminders_sent_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "due_reminders_sent_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"email_connection": {
                  Row: {
                    "created_at": string,"enabled": boolean,"failing_since": string | null,"from_address": string,"from_name": string,"host": string,"id": boolean,"last_checked_at": string | null,"last_error": string | null,"port": number,"preset": string,"status": string,"updated_at": string,"updated_by": string | null,"username": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"enabled"?: boolean,"failing_since"?: string | null,"from_address": string,"from_name": string,"host": string,"id"?: boolean,"last_checked_at"?: string | null,"last_error"?: string | null,"port": number,"preset"?: string,"status"?: string,"updated_at"?: string,"updated_by"?: string | null,"username": string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"enabled"?: boolean,"failing_since"?: string | null,"from_address"?: string,"from_name"?: string,"host"?: string,"id"?: boolean,"last_checked_at"?: string | null,"last_error"?: string | null,"port"?: number,"preset"?: string,"status"?: string,"updated_at"?: string,"updated_by"?: string | null,"username"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_connection_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"email_connection_secrets": {
                  Row: {
                    "id": boolean,"sealed": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: boolean,"sealed": string
                  }
                  Update: {
                    "id"?: boolean,"sealed"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_connection_secrets_id_fkey"
      columns: ["id"]
isOneToOne: true
      referencedRelation: "email_connection"
      referencedColumns: ["id"]
    }
                  ]
                },"email_digests": {
                  Row: {
                    "attempts": number,"created_at": string,"id": string,"last_error": string | null,"next_attempt_at": string,"notification_ids": (string)[],"sent_at": string | null,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"id"?: string,"last_error"?: string | null,"next_attempt_at"?: string,"notification_ids": (string)[],"sent_at"?: string | null,"status"?: string,"user_id": string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"id"?: string,"last_error"?: string | null,"next_attempt_at"?: string,"notification_ids"?: (string)[],"sent_at"?: string | null,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_digests_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"form_responses": {
                  Row: {
                    "answers": Json,"created_at": string,"form_id": string,"id": string,"ip_hash": string | null,"number": number,"source": string,"source_meta": Json,"submitted_by": string | null,"ticket_created_at": string | null,"ticket_created_by": string | null,"work_item_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: Json,"created_at"?: string,"form_id": string,"id"?: string,"ip_hash"?: string | null,"number": number,"source"?: string,"source_meta"?: Json,"submitted_by"?: string | null,"ticket_created_at"?: string | null,"ticket_created_by"?: string | null,"work_item_id"?: string | null
                  }
                  Update: {
                    "answers"?: Json,"created_at"?: string,"form_id"?: string,"id"?: string,"ip_hash"?: string | null,"number"?: number,"source"?: string,"source_meta"?: Json,"submitted_by"?: string | null,"ticket_created_at"?: string | null,"ticket_created_by"?: string | null,"work_item_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "form_responses_form_id_fkey"
      columns: ["form_id"]
isOneToOne: false
      referencedRelation: "forms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "form_responses_submitted_by_fkey"
      columns: ["submitted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "form_responses_ticket_created_by_fkey"
      columns: ["ticket_created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "form_responses_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "form_responses_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "form_responses_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    }
                  ]
                },"forms": {
                  Row: {
                    "accepting": boolean,"access": string,"access_project_id": string | null,"access_project_ids": (string)[],"created_at": string,"created_by": string | null,"deleted_at": string | null,"description": string,"draft": Json | null,"fields": Json,"id": string,"last_response_at": string | null,"published_at": string | null,"response_count": number,"slug": string,"thank_you": string,"ticket_enabled": boolean,"ticket_map": Json,"ticket_project_id": string | null,"ticket_status_id": string | null,"ticket_type_id": string | null,"title": string,"updated_at": string,"version": number,"wql_text": string | null
                  }
                  ComputedFields: "wql_text"
                  Insert: {
                    "accepting"?: boolean,"access"?: string,"access_project_id"?: string | null,"access_project_ids"?: (string)[],"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string,"draft"?: Json | null,"fields"?: Json,"id"?: string,"last_response_at"?: string | null,"published_at"?: string | null,"response_count"?: number,"slug"?: string,"thank_you"?: string,"ticket_enabled"?: boolean,"ticket_map"?: Json,"ticket_project_id"?: string | null,"ticket_status_id"?: string | null,"ticket_type_id"?: string | null,"title": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "accepting"?: boolean,"access"?: string,"access_project_id"?: string | null,"access_project_ids"?: (string)[],"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string,"draft"?: Json | null,"fields"?: Json,"id"?: string,"last_response_at"?: string | null,"published_at"?: string | null,"response_count"?: number,"slug"?: string,"thank_you"?: string,"ticket_enabled"?: boolean,"ticket_map"?: Json,"ticket_project_id"?: string | null,"ticket_status_id"?: string | null,"ticket_type_id"?: string | null,"title"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "forms_access_project_id_fkey"
      columns: ["access_project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "forms_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "forms_ticket_project_id_fkey"
      columns: ["ticket_project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "forms_ticket_status_id_fkey"
      columns: ["ticket_status_id"]
isOneToOne: false
      referencedRelation: "statuses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "forms_ticket_type_id_fkey"
      columns: ["ticket_type_id"]
isOneToOne: false
      referencedRelation: "work_item_types"
      referencedColumns: ["id"]
    }
                  ]
                },"git_branch_merges": {
                  Row: {
                    "branch": string,"connection_id": string,"merged_at": string,"repo": string
                  }
                  ComputedFields: never
                  Insert: {
                    "branch": string,"connection_id": string,"merged_at"?: string,"repo"?: string
                  }
                  Update: {
                    "branch"?: string,"connection_id"?: string,"merged_at"?: string,"repo"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "git_branch_merges_connection_id_fkey"
      columns: ["connection_id"]
isOneToOne: false
      referencedRelation: "github_connections"
      referencedColumns: ["id"]
    }
                  ]
                },"github_connection_secrets": {
                  Row: {
                    "connection_id": string,"created_at": string,"secret": string
                  }
                  ComputedFields: never
                  Insert: {
                    "connection_id": string,"created_at"?: string,"secret": string
                  }
                  Update: {
                    "connection_id"?: string,"created_at"?: string,"secret"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "github_connection_secrets_connection_id_fkey"
      columns: ["connection_id"]
isOneToOne: true
      referencedRelation: "github_connections"
      referencedColumns: ["id"]
    }
                  ]
                },"github_connections": {
                  Row: {
                    "created_at": string,"created_by": string | null,"done_on_fixes_commit": boolean,"id": string,"move_to_done_on_merge": boolean,"name": string | null,"project_id": string,"provider": string,"repo_full_name": string | null,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"done_on_fixes_commit"?: boolean,"id"?: string,"move_to_done_on_merge"?: boolean,"name"?: string | null,"project_id": string,"provider"?: string,"repo_full_name"?: string | null,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"done_on_fixes_commit"?: boolean,"id"?: string,"move_to_done_on_merge"?: boolean,"name"?: string | null,"project_id"?: string,"provider"?: string,"repo_full_name"?: string | null,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "github_connections_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"github_deliveries": {
                  Row: {
                    "action": string | null,"connection_id": string,"created_at": string,"delivery_id": string | null,"event": string,"id": string,"linked": number,"message": string | null,"moved": number,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action"?: string | null,"connection_id": string,"created_at"?: string,"delivery_id"?: string | null,"event": string,"id"?: string,"linked"?: number,"message"?: string | null,"moved"?: number,"status": string
                  }
                  Update: {
                    "action"?: string | null,"connection_id"?: string,"created_at"?: string,"delivery_id"?: string | null,"event"?: string,"id"?: string,"linked"?: number,"message"?: string | null,"moved"?: number,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "github_deliveries_connection_id_fkey"
      columns: ["connection_id"]
isOneToOne: false
      referencedRelation: "github_connections"
      referencedColumns: ["id"]
    }
                  ]
                },"intercom_links": {
                  Row: {
                    "conversation_id": string,"created_at": string,"created_by": string | null,"id": string,"title": string | null,"work_item_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "conversation_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"title"?: string | null,"work_item_id": string
                  }
                  Update: {
                    "conversation_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"title"?: string | null,"work_item_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "intercom_links_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "intercom_links_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intercom_links_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intercom_links_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    }
                  ]
                },"invites": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"created_by": string,"email": string | null,"expires_at": string,"id": string,"project_access": string,"project_ids": (string)[],"project_role": Database["public"]['Enums']["project_role"],"project_role_id": string | null,"revoked_at": string | null,"role": Database["public"]['Enums']["workspace_role"],"role_id": string | null,"token_hash": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"created_by": string,"email"?: string | null,"expires_at"?: string,"id"?: string,"project_access"?: string,"project_ids"?: (string)[],"project_role"?: Database["public"]['Enums']["project_role"],"project_role_id"?: string | null,"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["workspace_role"],"role_id"?: string | null,"token_hash": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"created_by"?: string,"email"?: string | null,"expires_at"?: string,"id"?: string,"project_access"?: string,"project_ids"?: (string)[],"project_role"?: Database["public"]['Enums']["project_role"],"project_role_id"?: string | null,"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["workspace_role"],"role_id"?: string | null,"token_hash"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "invites_project_role_id_fkey"
      columns: ["project_role_id"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invites_role_id_fkey"
      columns: ["role_id"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["id"]
    }
                  ]
                },"item_git_refs": {
                  Row: {
                    "author": string | null,"branch": string | null,"connection_id": string | null,"created_at": string,"id": string,"kind": Database["public"]['Enums']["git_ref_kind"],"number": number | null,"ref_key": string,"repo": string | null,"sha": string | null,"state": string | null,"title": string | null,"updated_at": string,"url": string | null,"work_item_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author"?: string | null,"branch"?: string | null,"connection_id"?: string | null,"created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["git_ref_kind"],"number"?: number | null,"ref_key": string,"repo"?: string | null,"sha"?: string | null,"state"?: string | null,"title"?: string | null,"updated_at"?: string,"url"?: string | null,"work_item_id": string
                  }
                  Update: {
                    "author"?: string | null,"branch"?: string | null,"connection_id"?: string | null,"created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["git_ref_kind"],"number"?: number | null,"ref_key"?: string,"repo"?: string | null,"sha"?: string | null,"state"?: string | null,"title"?: string | null,"updated_at"?: string,"url"?: string | null,"work_item_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "item_git_refs_connection_id_fkey"
      columns: ["connection_id"]
isOneToOne: false
      referencedRelation: "github_connections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "item_git_refs_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "item_git_refs_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "item_git_refs_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    }
                  ]
                },"labels": {
                  Row: {
                    "color": string,"created_at": string,"id": string,"name": string,"project_id": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string,"created_at"?: string,"id"?: string,"name": string,"project_id": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "color"?: string,"created_at"?: string,"id"?: string,"name"?: string,"project_id"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "labels_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"mcp_access": {
                  Row: {
                    "allowed": boolean,"created_at": string,"id": string,"team_id": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allowed": boolean,"created_at"?: string,"id"?: string,"team_id"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "allowed"?: boolean,"created_at"?: string,"id"?: string,"team_id"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "mcp_access_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mcp_access_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"milestones": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"description": string | null,"id": string,"name": string,"project_id": string,"state": Database["public"]['Enums']["milestone_state"],"target_date": string | null,"updated_at": string,"version": number,"planning_milestone_json": Json | null
                  }
                  ComputedFields: "planning_milestone_json"
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"description"?: string | null,"id"?: string,"name": string,"project_id": string,"state"?: Database["public"]['Enums']["milestone_state"],"target_date"?: string | null,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"description"?: string | null,"id"?: string,"name"?: string,"project_id"?: string,"state"?: Database["public"]['Enums']["milestone_state"],"target_date"?: string | null,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "milestones_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_channel_secrets": {
                  Row: {
                    "channel_id": string,"signing_secret_sealed": string | null,"url_sealed": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel_id": string,"signing_secret_sealed"?: string | null,"url_sealed": string
                  }
                  Update: {
                    "channel_id"?: string,"signing_secret_sealed"?: string | null,"url_sealed"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_channel_secrets_channel_id_fkey"
      columns: ["channel_id"]
isOneToOne: true
      referencedRelation: "notification_channels"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_channels": {
                  Row: {
                    "consecutive_failures": number,"created_at": string,"created_by": string | null,"enabled": boolean,"events": (string)[],"id": string,"kind": string,"last_delivery_at": string | null,"last_status": string | null,"name": string,"project_id": string | null,"space_id": string | null,"updated_at": string,"url_hint": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "consecutive_failures"?: number,"created_at"?: string,"created_by"?: string | null,"enabled"?: boolean,"events"?: (string)[],"id"?: string,"kind": string,"last_delivery_at"?: string | null,"last_status"?: string | null,"name": string,"project_id"?: string | null,"space_id"?: string | null,"updated_at"?: string,"url_hint": string,"version"?: number
                  }
                  Update: {
                    "consecutive_failures"?: number,"created_at"?: string,"created_by"?: string | null,"enabled"?: boolean,"events"?: (string)[],"id"?: string,"kind"?: string,"last_delivery_at"?: string | null,"last_status"?: string | null,"name"?: string,"project_id"?: string | null,"space_id"?: string | null,"updated_at"?: string,"url_hint"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_channels_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "notification_channels_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notification_channels_space_id_fkey"
      columns: ["space_id"]
isOneToOne: false
      referencedRelation: "spaces"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_outbox": {
                  Row: {
                    "attempts": number,"channel_id": string,"created_at": string,"event": string,"id": string,"last_error": string | null,"next_attempt_at": string,"payload": Json,"response_status": number | null,"sent_at": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"channel_id": string,"created_at"?: string,"event": string,"id"?: string,"last_error"?: string | null,"next_attempt_at"?: string,"payload": Json,"response_status"?: number | null,"sent_at"?: string | null,"status"?: string
                  }
                  Update: {
                    "attempts"?: number,"channel_id"?: string,"created_at"?: string,"event"?: string,"id"?: string,"last_error"?: string | null,"next_attempt_at"?: string,"payload"?: Json,"response_status"?: number | null,"sent_at"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_outbox_channel_id_fkey"
      columns: ["channel_id"]
isOneToOne: false
      referencedRelation: "notification_channels"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "actor_detail": string | null,"actor_id": string | null,"actor_label": string | null,"changes": (string)[],"created_at": string,"emailed_at": string | null,"entity_id": string,"entity_type": string,"id": string,"kind": string,"pushed_at": string | null,"read_at": string | null,"run_id": string | null,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_detail"?: string | null,"actor_id"?: string | null,"actor_label"?: string | null,"changes"?: (string)[],"created_at"?: string,"emailed_at"?: string | null,"entity_id": string,"entity_type": string,"id"?: string,"kind": string,"pushed_at"?: string | null,"read_at"?: string | null,"run_id"?: string | null,"title": string,"user_id": string
                  }
                  Update: {
                    "actor_detail"?: string | null,"actor_id"?: string | null,"actor_label"?: string | null,"changes"?: (string)[],"created_at"?: string,"emailed_at"?: string | null,"entity_id"?: string,"entity_type"?: string,"id"?: string,"kind"?: string,"pushed_at"?: string | null,"read_at"?: string | null,"run_id"?: string | null,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"oauth_clients": {
                  Row: {
                    "client_id": string,"client_name": string,"client_uri": string | null,"created_at": string,"id": string,"kind": string,"last_used_at": string | null,"metadata_fetched_at": string | null,"redirect_uris": (string)[],"secret_hash": string | null,"token_endpoint_auth_method": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"client_name": string,"client_uri"?: string | null,"created_at"?: string,"id"?: string,"kind": string,"last_used_at"?: string | null,"metadata_fetched_at"?: string | null,"redirect_uris": (string)[],"secret_hash"?: string | null,"token_endpoint_auth_method"?: string
                  }
                  Update: {
                    "client_id"?: string,"client_name"?: string,"client_uri"?: string | null,"created_at"?: string,"id"?: string,"kind"?: string,"last_used_at"?: string | null,"metadata_fetched_at"?: string | null,"redirect_uris"?: (string)[],"secret_hash"?: string | null,"token_endpoint_auth_method"?: string
                  }
                  Relationships: [
                    
                  ]
                },"oauth_codes": {
                  Row: {
                    "code_challenge": string,"code_hash": string,"created_at": string,"expires_at": string,"grant_id": string,"redirect_uri": string,"resource": string,"used_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code_challenge": string,"code_hash": string,"created_at"?: string,"expires_at": string,"grant_id": string,"redirect_uri": string,"resource": string,"used_at"?: string | null
                  }
                  Update: {
                    "code_challenge"?: string,"code_hash"?: string,"created_at"?: string,"expires_at"?: string,"grant_id"?: string,"redirect_uri"?: string,"resource"?: string,"used_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "oauth_codes_grant_id_fkey"
      columns: ["grant_id"]
isOneToOne: false
      referencedRelation: "oauth_grants"
      referencedColumns: ["id"]
    }
                  ]
                },"oauth_grants": {
                  Row: {
                    "app_name": string,"client_id": string,"created_at": string,"id": string,"last_used_at": string | null,"redirect_host": string,"resource": string,"revoked_at": string | null,"revoked_reason": string | null,"scopes": (string)[],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "app_name": string,"client_id": string,"created_at"?: string,"id"?: string,"last_used_at"?: string | null,"redirect_host": string,"resource": string,"revoked_at"?: string | null,"revoked_reason"?: string | null,"scopes": (string)[],"user_id": string
                  }
                  Update: {
                    "app_name"?: string,"client_id"?: string,"created_at"?: string,"id"?: string,"last_used_at"?: string | null,"redirect_host"?: string,"resource"?: string,"revoked_at"?: string | null,"revoked_reason"?: string | null,"scopes"?: (string)[],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "oauth_grants_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "oauth_clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "oauth_grants_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"oauth_tokens": {
                  Row: {
                    "created_at": string,"expires_at": string,"grant_id": string,"kind": string,"token_hash": string,"used_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at": string,"grant_id": string,"kind": string,"token_hash": string,"used_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"grant_id"?: string,"kind"?: string,"token_hash"?: string,"used_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "oauth_tokens_grant_id_fkey"
      columns: ["grant_id"]
isOneToOne: false
      referencedRelation: "oauth_grants"
      referencedColumns: ["id"]
    }
                  ]
                },"personal_access_tokens": {
                  Row: {
                    "created_at": string,"expires_at": string,"id": string,"last_used_at": string | null,"name": string,"prefix": string,"revoked_at": string | null,"scopes": (string)[],"token_hash": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at": string,"id"?: string,"last_used_at"?: string | null,"name": string,"prefix": string,"revoked_at"?: string | null,"scopes"?: (string)[],"token_hash": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"id"?: string,"last_used_at"?: string | null,"name"?: string,"prefix"?: string,"revoked_at"?: string | null,"scopes"?: (string)[],"token_hash"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "personal_access_tokens_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_path": string | null,"created_at": string,"date_format": string | null,"deactivated_at": string | null,"display_name": string,"email": string,"notification_prefs": Json,"project_access": string,"role_id": string | null,"time_zone": string,"updated_at": string,"user_id": string,"version": number,"workspace_role": Database["public"]['Enums']["workspace_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"created_at"?: string,"date_format"?: string | null,"deactivated_at"?: string | null,"display_name": string,"email": string,"notification_prefs"?: Json,"project_access"?: string,"role_id"?: string | null,"time_zone"?: string,"updated_at"?: string,"user_id": string,"version"?: number,"workspace_role"?: Database["public"]['Enums']["workspace_role"]
                  }
                  Update: {
                    "avatar_path"?: string | null,"created_at"?: string,"date_format"?: string | null,"deactivated_at"?: string | null,"display_name"?: string,"email"?: string,"notification_prefs"?: Json,"project_access"?: string,"role_id"?: string | null,"time_zone"?: string,"updated_at"?: string,"user_id"?: string,"version"?: number,"workspace_role"?: Database["public"]['Enums']["workspace_role"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_role_id_fkey"
      columns: ["role_id"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["id"]
    }
                  ]
                },"project_counters": {
                  Row: {
                    "next_number": number,"project_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "next_number"?: number,"project_id": string
                  }
                  Update: {
                    "next_number"?: number,"project_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_counters_project_id_fkey"
      columns: ["project_id"]
isOneToOne: true
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"project_key_aliases": {
                  Row: {
                    "created_at": string,"key": string,"project_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"key": string,"project_id": string
                  }
                  Update: {
                    "created_at"?: string,"key"?: string,"project_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_key_aliases_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"project_members": {
                  Row: {
                    "created_at": string,"id": string,"project_id": string,"role": Database["public"]['Enums']["project_role"],"role_id": string | null,"team_id": string | null,"updated_at": string,"user_id": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"project_id": string,"role"?: Database["public"]['Enums']["project_role"],"role_id"?: string | null,"team_id"?: string | null,"updated_at"?: string,"user_id"?: string | null,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"project_id"?: string,"role"?: Database["public"]['Enums']["project_role"],"role_id"?: string | null,"team_id"?: string | null,"updated_at"?: string,"user_id"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_members_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_members_role_id_fkey"
      columns: ["role_id"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_members_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"project_priorities": {
                  Row: {
                    "color": string,"created_at": string,"icon": string,"id": string,"level": Database["public"]['Enums']["priority"],"name": string,"position": number,"project_id": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string,"created_at"?: string,"icon"?: string,"id"?: string,"level": Database["public"]['Enums']["priority"],"name": string,"position"?: number,"project_id": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "color"?: string,"created_at"?: string,"icon"?: string,"id"?: string,"level"?: Database["public"]['Enums']["priority"],"name"?: string,"position"?: number,"project_id"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_priorities_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"projects": {
                  Row: {
                    "archived_at": string | null,"automations_paused": boolean,"client_portal_enabled": boolean,"color": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"description": string | null,"estimate_type": Database["public"]['Enums']["estimate_type"],"icon": string | null,"id": string,"key": string,"lead_id": string | null,"method": Database["public"]['Enums']["project_method"],"name": string,"point_scale": (number)[],"sprint_days": number,"updated_at": string,"version": number,"visibility": Database["public"]['Enums']["visibility"]
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"automations_paused"?: boolean,"client_portal_enabled"?: boolean,"color"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string | null,"estimate_type"?: Database["public"]['Enums']["estimate_type"],"icon"?: string | null,"id"?: string,"key": string,"lead_id"?: string | null,"method"?: Database["public"]['Enums']["project_method"],"name": string,"point_scale"?: (number)[],"sprint_days"?: number,"updated_at"?: string,"version"?: number,"visibility"?: Database["public"]['Enums']["visibility"]
                  }
                  Update: {
                    "archived_at"?: string | null,"automations_paused"?: boolean,"client_portal_enabled"?: boolean,"color"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string | null,"estimate_type"?: Database["public"]['Enums']["estimate_type"],"icon"?: string | null,"id"?: string,"key"?: string,"lead_id"?: string | null,"method"?: Database["public"]['Enums']["project_method"],"name"?: string,"point_scale"?: (number)[],"sprint_days"?: number,"updated_at"?: string,"version"?: number,"visibility"?: Database["public"]['Enums']["visibility"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "projects_lead_id_fkey"
      columns: ["lead_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"id": string,"last_used_at": string | null,"p256dh": string,"user_agent": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"id"?: string,"last_used_at"?: string | null,"p256dh": string,"user_agent"?: string | null,"user_id": string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"id"?: string,"last_used_at"?: string | null,"p256dh"?: string,"user_agent"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"rate_limit_hits": {
                  Row: {
                    "count": number,"key": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count"?: number,"key": string,"window_start": string
                  }
                  Update: {
                    "count"?: number,"key"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"recent_items": {
                  Row: {
                    "kind": string,"target_id": string,"user_id": string,"visited_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "kind": string,"target_id": string,"user_id": string,"visited_at"?: string
                  }
                  Update: {
                    "kind"?: string,"target_id"?: string,"user_id"?: string,"visited_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recent_items_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"recovery_codes": {
                  Row: {
                    "code_hash": string,"created_at": string,"id": string,"used_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code_hash": string,"created_at"?: string,"id"?: string,"used_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "code_hash"?: string,"created_at"?: string,"id"?: string,"used_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"roles": {
                  Row: {
                    "base": string,"created_at": string,"description": string,"id": string,"is_system": boolean,"key": string | null,"name": string,"permissions": (string)[],"position": number,"scope": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "base": string,"created_at"?: string,"description"?: string,"id"?: string,"is_system"?: boolean,"key"?: string | null,"name": string,"permissions"?: (string)[],"position"?: number,"scope": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "base"?: string,"created_at"?: string,"description"?: string,"id"?: string,"is_system"?: boolean,"key"?: string | null,"name"?: string,"permissions"?: (string)[],"position"?: number,"scope"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"saved_views": {
                  Row: {
                    "columns": Json,"created_at": string,"filters": Json,"id": string,"name": string,"owner_id": string,"project_id": string | null,"shared": boolean,"updated_at": string,"version": number,"view_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "columns"?: Json,"created_at"?: string,"filters"?: Json,"id"?: string,"name": string,"owner_id": string,"project_id"?: string | null,"shared"?: boolean,"updated_at"?: string,"version"?: number,"view_type"?: string
                  }
                  Update: {
                    "columns"?: Json,"created_at"?: string,"filters"?: Json,"id"?: string,"name"?: string,"owner_id"?: string,"project_id"?: string | null,"shared"?: boolean,"updated_at"?: string,"version"?: number,"view_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_views_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "saved_views_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"schema_migrations": {
                  Row: {
                    "applied_at": string,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "applied_at"?: string,"version": string
                  }
                  Update: {
                    "applied_at"?: string,"version"?: string
                  }
                  Relationships: [
                    
                  ]
                },"space_members": {
                  Row: {
                    "created_at": string,"id": string,"role": Database["public"]['Enums']["project_role"],"space_id": string,"team_id": string | null,"updated_at": string,"user_id": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"role"?: Database["public"]['Enums']["project_role"],"space_id": string,"team_id"?: string | null,"updated_at"?: string,"user_id"?: string | null,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"role"?: Database["public"]['Enums']["project_role"],"space_id"?: string,"team_id"?: string | null,"updated_at"?: string,"user_id"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "space_members_space_id_fkey"
      columns: ["space_id"]
isOneToOne: false
      referencedRelation: "spaces"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "space_members_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "space_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"spaces": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"description": string | null,"icon": string | null,"id": string,"name": string,"updated_at": string,"version": number,"visibility": Database["public"]['Enums']["visibility"]
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string | null,"icon"?: string | null,"id"?: string,"name": string,"updated_at"?: string,"version"?: number,"visibility"?: Database["public"]['Enums']["visibility"]
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string | null,"icon"?: string | null,"id"?: string,"name"?: string,"updated_at"?: string,"version"?: number,"visibility"?: Database["public"]['Enums']["visibility"]
                  }
                  Relationships: [
                    
                  ]
                },"sprint_snapshots": {
                  Row: {
                    "created_at": string,"day": string,"done_points": number,"remaining_points": number,"sprint_id": string,"total_points": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"day": string,"done_points"?: number,"remaining_points"?: number,"sprint_id": string,"total_points"?: number
                  }
                  Update: {
                    "created_at"?: string,"day"?: string,"done_points"?: number,"remaining_points"?: number,"sprint_id"?: string,"total_points"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprint_snapshots_sprint_id_fkey"
      columns: ["sprint_id"]
isOneToOne: false
      referencedRelation: "sprints"
      referencedColumns: ["id"]
    }
                  ]
                },"sprints": {
                  Row: {
                    "capacity_points": number | null,"completed_at": string | null,"created_at": string,"end_at": string | null,"goal": string | null,"id": string,"name": string,"project_id": string,"start_at": string | null,"started_at": string | null,"state": Database["public"]['Enums']["sprint_state"],"updated_at": string,"version": number,"planning_sprint_json": Json | null
                  }
                  ComputedFields: "planning_sprint_json"
                  Insert: {
                    "capacity_points"?: number | null,"completed_at"?: string | null,"created_at"?: string,"end_at"?: string | null,"goal"?: string | null,"id"?: string,"name": string,"project_id": string,"start_at"?: string | null,"started_at"?: string | null,"state"?: Database["public"]['Enums']["sprint_state"],"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "capacity_points"?: number | null,"completed_at"?: string | null,"created_at"?: string,"end_at"?: string | null,"goal"?: string | null,"id"?: string,"name"?: string,"project_id"?: string,"start_at"?: string | null,"started_at"?: string | null,"state"?: Database["public"]['Enums']["sprint_state"],"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprints_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"starred_items": {
                  Row: {
                    "created_at": string,"kind": string,"target_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"kind": string,"target_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"kind"?: string,"target_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "starred_items_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"statuses": {
                  Row: {
                    "category": Database["public"]['Enums']["status_category"],"color": string | null,"created_at": string,"id": string,"name": string,"position": number,"project_id": string,"updated_at": string,"version": number,"wip_limit": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: Database["public"]['Enums']["status_category"],"color"?: string | null,"created_at"?: string,"id"?: string,"name": string,"position"?: number,"project_id": string,"updated_at"?: string,"version"?: number,"wip_limit"?: number | null
                  }
                  Update: {
                    "category"?: Database["public"]['Enums']["status_category"],"color"?: string | null,"created_at"?: string,"id"?: string,"name"?: string,"position"?: number,"project_id"?: string,"updated_at"?: string,"version"?: number,"wip_limit"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "statuses_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"team_members": {
                  Row: {
                    "created_at": string,"is_lead": boolean,"team_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"is_lead"?: boolean,"team_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"is_lead"?: boolean,"team_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_members_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"teams": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"description": string | null,"id": string,"name": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"description"?: string | null,"id"?: string,"name": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"description"?: string | null,"id"?: string,"name"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"time_off": {
                  Row: {
                    "created_at": string,"created_by": string | null,"ends_on": string,"id": string,"note": string | null,"starts_on": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"ends_on": string,"id"?: string,"note"?: string | null,"starts_on": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"ends_on"?: string,"id"?: string,"note"?: string | null,"starts_on"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "time_off_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"ui_layouts": {
                  Row: {
                    "my_work": Json | null,"project_overview": Json | null,"project_tabs": (string)[] | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "my_work"?: Json | null,"project_overview"?: Json | null,"project_tabs"?: (string)[] | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "my_work"?: Json | null,"project_overview"?: Json | null,"project_tabs"?: (string)[] | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ui_layouts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"update_link": {
                  Row: {
                    "auto_update": boolean,"connected_at": string | null,"connected_by": string | null,"id": number,"repo": string | null,"run_by": string | null,"run_id": number | null,"run_started_at": string | null,"run_url": string | null,"run_version": string | null,"token_hint": string | null,"token_sealed": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auto_update"?: boolean,"connected_at"?: string | null,"connected_by"?: string | null,"id"?: number,"repo"?: string | null,"run_by"?: string | null,"run_id"?: number | null,"run_started_at"?: string | null,"run_url"?: string | null,"run_version"?: string | null,"token_hint"?: string | null,"token_sealed"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "auto_update"?: boolean,"connected_at"?: string | null,"connected_by"?: string | null,"id"?: number,"repo"?: string | null,"run_by"?: string | null,"run_id"?: number | null,"run_started_at"?: string | null,"run_url"?: string | null,"run_version"?: string | null,"token_hint"?: string | null,"token_sealed"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "update_link_connected_by_fkey"
      columns: ["connected_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "update_link_run_by_fkey"
      columns: ["run_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"usage_active_users": {
                  Row: {
                    "active_days": number,"last_active_day": string,"source": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active_days"?: number,"last_active_day": string,"source": string,"user_id": string
                  }
                  Update: {
                    "active_days"?: number,"last_active_day"?: string,"source"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"usage_counters": {
                  Row: {
                    "count": number,"day": string,"detail": string,"event": string,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count"?: number,"day": string,"detail"?: string,"event": string,"source": string
                  }
                  Update: {
                    "count"?: number,"day"?: string,"detail"?: string,"event"?: string,"source"?: string
                  }
                  Relationships: [
                    
                  ]
                },"watchers": {
                  Row: {
                    "created_at": string,"user_id": string,"work_item_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string,"work_item_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string,"work_item_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "watchers_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "watchers_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "watchers_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "watchers_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    }
                  ]
                },"weekly_emails": {
                  Row: {
                    "attempts": number,"created_at": string,"last_error": string | null,"next_try_at": string | null,"sent_at": string | null,"status": string,"user_id": string,"week": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"last_error"?: string | null,"next_try_at"?: string | null,"sent_at"?: string | null,"status"?: string,"user_id": string,"week": string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"last_error"?: string | null,"next_try_at"?: string | null,"sent_at"?: string | null,"status"?: string,"user_id"?: string,"week"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "weekly_emails_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"work_item_events": {
                  Row: {
                    "actor_id": string | null,"at": string,"from_id": string | null,"id": number,"kind": string,"to_category": Database["public"]['Enums']["status_category"] | null,"to_id": string | null,"work_item_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"at"?: string,"from_id"?: string | null,"id"?: never,"kind": string,"to_category"?: Database["public"]['Enums']["status_category"] | null,"to_id"?: string | null,"work_item_id": string
                  }
                  Update: {
                    "actor_id"?: string | null,"at"?: string,"from_id"?: string | null,"id"?: never,"kind"?: string,"to_category"?: Database["public"]['Enums']["status_category"] | null,"to_id"?: string | null,"work_item_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_item_events_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_item_events_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_item_events_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    }
                  ]
                },"work_item_labels": {
                  Row: {
                    "created_at": string,"label_id": string,"work_item_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"label_id": string,"work_item_id": string
                  }
                  Update: {
                    "created_at"?: string,"label_id"?: string,"work_item_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_item_labels_label_id_fkey"
      columns: ["label_id"]
isOneToOne: false
      referencedRelation: "labels"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_item_labels_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_item_labels_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_item_labels_work_item_id_fkey"
      columns: ["work_item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    }
                  ]
                },"work_item_links": {
                  Row: {
                    "created_at": string,"created_by": string | null,"from_id": string,"id": string,"kind": Database["public"]['Enums']["link_kind"],"to_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"from_id": string,"id"?: string,"kind": Database["public"]['Enums']["link_kind"],"to_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"from_id"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["link_kind"],"to_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_item_links_from_id_fkey"
      columns: ["from_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_item_links_from_id_fkey"
      columns: ["from_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_item_links_from_id_fkey"
      columns: ["from_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_item_links_to_id_fkey"
      columns: ["to_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_item_links_to_id_fkey"
      columns: ["to_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_item_links_to_id_fkey"
      columns: ["to_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    }
                  ]
                },"work_item_types": {
                  Row: {
                    "color": string | null,"created_at": string,"hidden": boolean,"icon": string,"id": string,"level": Database["public"]['Enums']["type_level"],"name": string,"position": number,"project_id": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string | null,"created_at"?: string,"hidden"?: boolean,"icon"?: string,"id"?: string,"level"?: Database["public"]['Enums']["type_level"],"name": string,"position"?: number,"project_id": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "color"?: string | null,"created_at"?: string,"hidden"?: boolean,"icon"?: string,"id"?: string,"level"?: Database["public"]['Enums']["type_level"],"name"?: string,"position"?: number,"project_id"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_item_types_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"work_items": {
                  Row: {
                    "assignee_id": string | null,"completed_at": string | null,"created_at": string,"created_via": string | null,"deleted_at": string | null,"description": Json | null,"description_text": string | null,"due_date": string | null,"estimate_hours": number | null,"form_id": string | null,"form_response_id": string | null,"id": string,"is_blocked": boolean,"milestone_id": string | null,"number": number,"parent_id": string | null,"pr_url": string | null,"priority": Database["public"]['Enums']["priority"],"priority_id": string | null,"project_id": string,"rank": string,"reporter_id": string | null,"search_vector": unknown,"sprint_id": string | null,"start_date": string | null,"status_id": string,"story_points": number | null,"title": string,"type_id": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_id"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_via"?: string | null,"deleted_at"?: string | null,"description"?: Json | null,"description_text"?: string | null,"due_date"?: string | null,"estimate_hours"?: number | null,"form_id"?: string | null,"form_response_id"?: string | null,"id"?: string,"is_blocked"?: boolean,"milestone_id"?: string | null,"number": number,"parent_id"?: string | null,"pr_url"?: string | null,"priority"?: Database["public"]['Enums']["priority"],"priority_id"?: string | null,"project_id": string,"rank": string,"reporter_id"?: string | null,"search_vector"?: never,"sprint_id"?: string | null,"start_date"?: string | null,"status_id": string,"story_points"?: number | null,"title": string,"type_id": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "assignee_id"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_via"?: string | null,"deleted_at"?: string | null,"description"?: Json | null,"description_text"?: string | null,"due_date"?: string | null,"estimate_hours"?: number | null,"form_id"?: string | null,"form_response_id"?: string | null,"id"?: string,"is_blocked"?: boolean,"milestone_id"?: string | null,"number"?: number,"parent_id"?: string | null,"pr_url"?: string | null,"priority"?: Database["public"]['Enums']["priority"],"priority_id"?: string | null,"project_id"?: string,"rank"?: string,"reporter_id"?: string | null,"search_vector"?: never,"sprint_id"?: string | null,"start_date"?: string | null,"status_id"?: string,"story_points"?: number | null,"title"?: string,"type_id"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_items_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "work_items_milestone_id_fkey"
      columns: ["milestone_id"]
isOneToOne: false
      referencedRelation: "milestone_progress"
      referencedColumns: ["milestone_id"]
    },{
      foreignKeyName: "work_items_milestone_id_fkey"
      columns: ["milestone_id"]
isOneToOne: false
      referencedRelation: "milestones"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_priority_id_fkey"
      columns: ["priority_id"]
isOneToOne: false
      referencedRelation: "project_priorities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "work_items_sprint_id_fkey"
      columns: ["sprint_id"]
isOneToOne: false
      referencedRelation: "sprints"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_status_id_fkey"
      columns: ["status_id"]
isOneToOne: false
      referencedRelation: "statuses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_type_id_fkey"
      columns: ["type_id"]
isOneToOne: false
      referencedRelation: "work_item_types"
      referencedColumns: ["id"]
    }
                  ]
                },"workspace_settings": {
                  Row: {
                    "automation_log_days": number,"automations_ai_can_enable": boolean,"automations_enabled": boolean,"automations_tick_at": string | null,"created_at": string,"date_format": string,"default_point_scale": (number)[],"default_sprint_days": number,"id": number,"installed_version": string | null,"latest_checked_at": string | null,"latest_notes": string | null,"latest_security": boolean,"latest_url": string | null,"latest_version": string | null,"logo_path": string | null,"mcp_enabled": boolean,"mcp_read_only": boolean,"name": string,"onboarded": boolean,"record_history": boolean,"require_mfa": boolean,"site_url": string | null,"skipped_version": string | null,"smtp_config": Json | null,"trash_purged_at": string | null,"updated_at": string,"usage_stats_attempts": number,"usage_stats_enabled": boolean,"usage_stats_key": string | null,"usage_stats_last_sent": string | null,"usage_stats_next_try_at": string | null,"version": number,"week_start": number
                  }
                  ComputedFields: never
                  Insert: {
                    "automation_log_days"?: number,"automations_ai_can_enable"?: boolean,"automations_enabled"?: boolean,"automations_tick_at"?: string | null,"created_at"?: string,"date_format"?: string,"default_point_scale"?: (number)[],"default_sprint_days"?: number,"id"?: number,"installed_version"?: string | null,"latest_checked_at"?: string | null,"latest_notes"?: string | null,"latest_security"?: boolean,"latest_url"?: string | null,"latest_version"?: string | null,"logo_path"?: string | null,"mcp_enabled"?: boolean,"mcp_read_only"?: boolean,"name"?: string,"onboarded"?: boolean,"record_history"?: boolean,"require_mfa"?: boolean,"site_url"?: string | null,"skipped_version"?: string | null,"smtp_config"?: Json | null,"trash_purged_at"?: string | null,"updated_at"?: string,"usage_stats_attempts"?: number,"usage_stats_enabled"?: boolean,"usage_stats_key"?: string | null,"usage_stats_last_sent"?: string | null,"usage_stats_next_try_at"?: string | null,"version"?: number,"week_start"?: number
                  }
                  Update: {
                    "automation_log_days"?: number,"automations_ai_can_enable"?: boolean,"automations_enabled"?: boolean,"automations_tick_at"?: string | null,"created_at"?: string,"date_format"?: string,"default_point_scale"?: (number)[],"default_sprint_days"?: number,"id"?: number,"installed_version"?: string | null,"latest_checked_at"?: string | null,"latest_notes"?: string | null,"latest_security"?: boolean,"latest_url"?: string | null,"latest_version"?: string | null,"logo_path"?: string | null,"mcp_enabled"?: boolean,"mcp_read_only"?: boolean,"name"?: string,"onboarded"?: boolean,"record_history"?: boolean,"require_mfa"?: boolean,"site_url"?: string | null,"skipped_version"?: string | null,"smtp_config"?: Json | null,"trash_purged_at"?: string | null,"updated_at"?: string,"usage_stats_attempts"?: number,"usage_stats_enabled"?: boolean,"usage_stats_key"?: string | null,"usage_stats_last_sent"?: string | null,"usage_stats_next_try_at"?: string | null,"version"?: number,"week_start"?: number
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "item_rollups": {
                  Row: {
                    "children": number,"children_done": number,"item_id": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "work_items_parent_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_parent_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_parent_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    }
                  ]
                },"milestone_progress": {
                  Row: {
                    "done": number,"milestone_id": string,"points_done": number,"points_total": number,"project_id": string,"total": number
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "milestones_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"my_notifications": {
                  Row: {
                    "actor_avatar_path": string | null,"actor_id": string | null,"actor_name": string | null,"changes": (string)[],"created_at": string,"doc_space_id": string | null,"entity_id": string,"entity_type": string,"id": string,"item_number": number | null,"item_title": string | null,"kind": string,"project_key": string | null,"read_at": string | null,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "docs_space_id_fkey"
      columns: ["doc_space_id"]
isOneToOne: false
      referencedRelation: "spaces"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"planning_cards": {
                  Row: {
                    "assignee_id": string | null,"category": Database["public"]['Enums']["status_category"],"children": number,"children_done": number,"completed_at": string | null,"due_date": string | null,"form_id": string | null,"id": string,"is_blocked": boolean,"label_ids": (string)[],"milestone_id": string | null,"number": number,"parent_id": string | null,"parent_key": string | null,"parent_title": string | null,"priority": Database["public"]['Enums']["priority"],"priority_id": string | null,"project_id": string,"rank": string,"sprint_id": string | null,"start_date": string | null,"status_id": string,"story_points": number | null,"title": string,"type_id": string,"type_level": Database["public"]['Enums']["type_level"],"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "work_items_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "work_items_milestone_id_fkey"
      columns: ["milestone_id"]
isOneToOne: false
      referencedRelation: "milestone_progress"
      referencedColumns: ["milestone_id"]
    },{
      foreignKeyName: "work_items_milestone_id_fkey"
      columns: ["milestone_id"]
isOneToOne: false
      referencedRelation: "milestones"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_priority_id_fkey"
      columns: ["priority_id"]
isOneToOne: false
      referencedRelation: "project_priorities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_sprint_id_fkey"
      columns: ["sprint_id"]
isOneToOne: false
      referencedRelation: "sprints"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_status_id_fkey"
      columns: ["status_id"]
isOneToOne: false
      referencedRelation: "statuses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_type_id_fkey"
      columns: ["type_id"]
isOneToOne: false
      referencedRelation: "work_item_types"
      referencedColumns: ["id"]
    }
                  ]
                },"work_item_list": {
                  Row: {
                    "assignee_id": string | null,"children": number | null,"children_done": number | null,"completed_at": string | null,"created_at": string,"deleted_at": string | null,"due_date": string | null,"estimate_hours": number | null,"form_id": string | null,"id": string,"is_blocked": boolean,"key": string | null,"label_ids": (string)[],"milestone_id": string | null,"number": number,"parent_id": string | null,"pr_url": string | null,"priority": Database["public"]['Enums']["priority"],"priority_id": string | null,"project_active": boolean | null,"project_color": string | null,"project_icon": string | null,"project_id": string,"project_key": string,"project_name": string,"rank": string,"reporter_id": string | null,"search_vector": unknown,"sprint_id": string | null,"sprint_state": Database["public"]['Enums']["sprint_state"] | null,"start_date": string | null,"status_category": Database["public"]['Enums']["status_category"],"status_id": string,"status_position": number,"story_points": number | null,"title": string,"type_id": string,"updated_at": string,"version": number,"wql_comments": unknown,"wql_custom": string | null,"wql_description": string | null,"wql_parent_key": string | null,"wql_watchers": (string)[] | null
                  }
                  ComputedFields: "wql_comments" | "wql_custom" | "wql_description" | "wql_parent_key" | "wql_watchers"
                  Relationships: [
                    {
      foreignKeyName: "work_items_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "work_items_milestone_id_fkey"
      columns: ["milestone_id"]
isOneToOne: false
      referencedRelation: "milestone_progress"
      referencedColumns: ["milestone_id"]
    },{
      foreignKeyName: "work_items_milestone_id_fkey"
      columns: ["milestone_id"]
isOneToOne: false
      referencedRelation: "milestones"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "planning_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "work_item_list"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "work_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_priority_id_fkey"
      columns: ["priority_id"]
isOneToOne: false
      referencedRelation: "project_priorities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "work_items_sprint_id_fkey"
      columns: ["sprint_id"]
isOneToOne: false
      referencedRelation: "sprints"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_status_id_fkey"
      columns: ["status_id"]
isOneToOne: false
      referencedRelation: "statuses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_items_type_id_fkey"
      columns: ["type_id"]
isOneToOne: false
      referencedRelation: "work_item_types"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "admin_activity":
{ Args: { "p_actor"?: string,"p_before"?: string,"p_before_id"?: string,"p_entity_type"?: string,"p_from"?: string,"p_limit"?: number,"p_project"?: string,"p_to"?: string }; Returns: Json
                           },
"admin_people":
{ Args: Record<PropertyKey, never>; Returns: {
              "avatar_path": string,"created_at": string,"deactivated_at": string,"display_name": string,"email": string,"last_sign_in_at": string,"mfa_enabled": boolean,"team_count": number,"user_id": string,"version": number,"workspace_role": Database["public"]['Enums']["workspace_role"]
            }[]
                           },
"my_mfa_enabled":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"analytics_flow":
{ Args: { "p_from"?: string,"p_group"?: string,"p_kind": string,"p_limit"?: number,"p_to"?: string,"p_where"?: Json }; Returns: Json
                           },
"analytics_options":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"analytics_query":
{ Args: { "p_from"?: string,"p_kind": string,"p_limit"?: number,"p_to"?: string,"p_where"?: Json }; Returns: Json
                           },
"app_handoff_take":
{ Args: { "p_hash": string }; Returns: Json
                           },
"app_outbox_claim":
{ Args: { "p_limit"?: number }; Returns: {
              "attempts": number,
"created_at": string,
"id": string,
"kind": string,
"last_error": string | null,
"next_attempt_at": string,
"payload": Json,
"provider": string,
"sent_at": string | null,
"status": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "app_outbox"
        isOneToOne: false
        isSetofReturn: true
      } },
"app_outbox_result":
{ Args: { "p_error": string,"p_give_up"?: boolean,"p_id": string,"p_ok": boolean }; Returns: undefined
                           },
"app_session_check":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"app_session_revoke":
{ Args: { "p_id": string }; Returns: boolean
                           },
"app_session_revoke_internal":
{ Args: { "p_id": string,"p_reason": string }; Returns: boolean
                           },
"app_session_start":
{ Args: { "p_app_version": string,"p_auth_session": string,"p_device_name": string,"p_platform": string,"p_user": string }; Returns: {
              "app_version": string | null,
"auth_session_id": string,
"created_at": string,
"device_name": string,
"id": string,
"last_used_at": string,
"platform": string,
"push_token": string | null,
"push_token_updated_at": string | null,
"revoked_at": string | null,
"revoked_reason": string | null,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "app_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"app_sessions_revoke_mine":
{ Args: { "p_except"?: string,"p_reason": string }; Returns: number
                           },
"app_web_session_start":
{ Args: { "p_aal": string,"p_app_session": string,"p_auth_session": string,"p_doc": string,"p_user": string }; Returns: undefined
                           },
"app_web_session_state":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"attachment_complete":
{ Args: { "p_content_type": string,"p_id": string }; Returns: Json
                           },
"attachments_discard":
{ Args: { "p_ids": (string)[] }; Returns: string[]
                           },
"automation_admins":
{ Args: { "p_project": string }; Returns: string[]
                           },
"automation_claim_events":
{ Args: { "p_limit"?: number }; Returns: {
              "actor_id": string | null,
"actor_kind": string,
"attempts": number,
"claimed_until": string | null,
"created_at": string,
"data": Json,
"id": string,
"item_id": string | null,
"kind": string,
"processed_at": string | null,
"project_id": string,
"rule_id": string | null,
"run_id": string | null,
"status": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "automation_events"
        isOneToOne: false
        isSetofReturn: true
      } },
"automation_claim_run":
{ Args: { "p_id": string }; Returns: {
              "attempts": number,
"chain": Json,
"context": Json,
"created_at": string,
"current_node": string | null,
"error": string | null,
"event_id": string | null,
"finished_at": string | null,
"graph": Json,
"id": string,
"item_id": string | null,
"next_attempt_at": string,
"project_id": string,
"rule_id": string,
"rule_version": number,
"source": string,
"started_at": string | null,
"started_by": string | null,
"status": string,
"trigger": Json,
"wait_kind": string | null,
"wait_until": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "automation_runs"
        isOneToOne: false
        isSetofReturn: true
      } },
"automation_claim_runs":
{ Args: { "p_limit"?: number }; Returns: {
              "attempts": number,
"chain": Json,
"context": Json,
"created_at": string,
"current_node": string | null,
"error": string | null,
"event_id": string | null,
"finished_at": string | null,
"graph": Json,
"id": string,
"item_id": string | null,
"next_attempt_at": string,
"project_id": string,
"rule_id": string,
"rule_version": number,
"source": string,
"started_at": string | null,
"started_by": string | null,
"status": string,
"trigger": Json,
"wait_kind": string | null,
"wait_until": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "automation_runs"
        isOneToOne: false
        isSetofReturn: true
      } },
"automation_cleanup":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"automation_create_item":
{ Args: { "p": Json }; Returns: {
              "assignee_id": string | null,
"completed_at": string | null,
"created_at": string,
"created_via": string | null,
"deleted_at": string | null,
"description": Json | null,
"description_text": string | null,
"due_date": string | null,
"estimate_hours": number | null,
"form_id": string | null,
"form_response_id": string | null,
"id": string,
"is_blocked": boolean,
"milestone_id": string | null,
"number": number,
"parent_id": string | null,
"pr_url": string | null,
"priority": Database["public"]['Enums']["priority"],
"priority_id": string | null,
"project_id": string,
"rank": string,
"reporter_id": string | null,
"search_vector": unknown,
"sprint_id": string | null,
"start_date": string | null,
"status_id": string,
"story_points": number | null,
"title": string,
"type_id": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "work_items"
        isOneToOne: true
        isSetofReturn: false
      } },
"automation_next_turn":
{ Args: { "p_rule": string }; Returns: number
                           },
"automation_people_in_project":
{ Args: { "p_project": string,"p_users": (string)[] }; Returns: (string)[]
                           },
"automation_run_counts":
{ Args: { "p_project": string }; Returns: {
              "failed": number,"rule_id": string,"runs": number,"waiting": number
            }[]
                           },
"board_set_shares":
{ Args: { "p_everyone": boolean,"p_id": string,"p_teams": (string)[],"p_users": (string)[] }; Returns: Json
                           },
"change_project_key":
{ Args: { "p_key": string,"p_project": string }; Returns: {
              "archived_at": string | null,
"automations_paused": boolean,
"client_portal_enabled": boolean,
"color": string | null,
"created_at": string,
"created_by": string | null,
"deleted_at": string | null,
"description": string | null,
"estimate_type": Database["public"]['Enums']["estimate_type"],
"icon": string | null,
"id": string,
"key": string,
"lead_id": string | null,
"method": Database["public"]['Enums']["project_method"],
"name": string,
"point_scale": (number)[],
"sprint_days": number,
"updated_at": string,
"version": number,
"visibility": Database["public"]['Enums']["visibility"]
            }
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: true
        isSetofReturn: false
      } },
"claim_push_batch":
{ Args: { "p_limit"?: number }; Returns: {
              "actor_name": string,"changes": (string)[],"created_at": string,"doc_space_id": string,"entity_id": string,"entity_type": string,"id": string,"item_number": number,"kind": string,"prefs": Json,"project_key": string,"subscriptions": Json,"title": string,"user_id": string
            }[]
                           },
"complete_sprint":
{ Args: { "p_sprint": string,"p_target": string }; Returns: {
              "capacity_points": number | null,
"completed_at": string | null,
"created_at": string,
"end_at": string | null,
"goal": string | null,
"id": string,
"name": string,
"project_id": string,
"start_at": string | null,
"started_at": string | null,
"state": Database["public"]['Enums']["sprint_state"],
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "sprints"
        isOneToOne: true
        isSetofReturn: false
      } },
"copy_project_config":
{ Args: { "p_from": string,"p_kind": string,"p_project": string }; Returns: number
                           },
"copy_project_labels":
{ Args: { "p_from": string,"p_project": string }; Returns: number
                           },
"create_project":
{ Args: { "p": Json }; Returns: {
              "archived_at": string | null,
"automations_paused": boolean,
"client_portal_enabled": boolean,
"color": string | null,
"created_at": string,
"created_by": string | null,
"deleted_at": string | null,
"description": string | null,
"estimate_type": Database["public"]['Enums']["estimate_type"],
"icon": string | null,
"id": string,
"key": string,
"lead_id": string | null,
"method": Database["public"]['Enums']["project_method"],
"name": string,
"point_scale": (number)[],
"sprint_days": number,
"updated_at": string,
"version": number,
"visibility": Database["public"]['Enums']["visibility"]
            }
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_space":
{ Args: { "p": Json }; Returns: {
              "archived_at": string | null,
"created_at": string,
"created_by": string | null,
"deleted_at": string | null,
"description": string | null,
"icon": string | null,
"id": string,
"name": string,
"updated_at": string,
"version": number,
"visibility": Database["public"]['Enums']["visibility"]
            }
                          SetofOptions: {
        from: "*"
        to: "spaces"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_work_item":
{ Args: { "p": Json }; Returns: {
              "assignee_id": string | null,
"completed_at": string | null,
"created_at": string,
"created_via": string | null,
"deleted_at": string | null,
"description": Json | null,
"description_text": string | null,
"due_date": string | null,
"estimate_hours": number | null,
"form_id": string | null,
"form_response_id": string | null,
"id": string,
"is_blocked": boolean,
"milestone_id": string | null,
"number": number,
"parent_id": string | null,
"pr_url": string | null,
"priority": Database["public"]['Enums']["priority"],
"priority_id": string | null,
"project_id": string,
"rank": string,
"reporter_id": string | null,
"search_vector": unknown,
"sprint_id": string | null,
"start_date": string | null,
"status_id": string,
"story_points": number | null,
"title": string,
"type_id": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "work_items"
        isOneToOne: true
        isSetofReturn: false
      } },
"dashboard_create_first":
{ Args: { "p_filter": Json,"p_name": string,"p_widgets": Json }; Returns: string
                           },
"dashboard_health":
{ Args: { "p_project"?: string }; Returns: Json
                           },
"dashboard_me":
{ Args: { "p_from"?: string,"p_to"?: string }; Returns: Json
                           },
"dashboard_overdue":
{ Args: { "p_limit"?: number,"p_person"?: string,"p_project"?: string }; Returns: Json
                           },
"dashboard_people":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"dashboard_set_default":
{ Args: { "p_id": string | null }; Returns: undefined
                           },
"dashboard_set_shares":
{ Args: { "p_everyone": boolean,"p_id": string,"p_teams": (string)[],"p_users": (string)[] }; Returns: Json
                           },
"dashboard_throughput":
{ Args: { "p_from"?: string,"p_person"?: string,"p_project"?: string,"p_to"?: string }; Returns: Json
                           },
"dashboard_workload":
{ Args: { "p_from"?: string,"p_person"?: string,"p_project"?: string,"p_to"?: string }; Returns: Json
                           },
"delete_item_type":
{ Args: { "p_target"?: string,"p_type": string }; Returns: number
                           },
"delete_priority":
{ Args: { "p_priority": string,"p_target"?: string }; Returns: number
                           },
"delete_role":
{ Args: { "p_replace"?: string,"p_role": string }; Returns: undefined
                           },
"delete_status":
{ Args: { "p_status": string,"p_target"?: string }; Returns: number
                           },
"doc_detail":
{ Args: { "p_doc": string }; Returns: Json
                           },
"doc_state":
{ Args: { "p_doc": string }; Returns: {
              "deleted": boolean,"my_role": Database["public"]['Enums']["project_role"],"state": string,"version": number
            }[]
                           },
"due_reminders_run":
{ Args: { "p_limit"?: number }; Returns: number
                           },
"duplicate_project":
{ Args: { "p": Json,"p_from": string }; Returns: {
              "archived_at": string | null,
"automations_paused": boolean,
"client_portal_enabled": boolean,
"color": string | null,
"created_at": string,
"created_by": string | null,
"deleted_at": string | null,
"description": string | null,
"estimate_type": Database["public"]['Enums']["estimate_type"],
"icon": string | null,
"id": string,
"key": string,
"lead_id": string | null,
"method": Database["public"]['Enums']["project_method"],
"name": string,
"point_scale": (number)[],
"sprint_days": number,
"updated_at": string,
"version": number,
"visibility": Database["public"]['Enums']["visibility"]
            }
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: true
        isSetofReturn: false
      } },
"email_digest_build":
{ Args: { "p_limit"?: number,"p_window"?: string }; Returns: number
                           },
"email_digest_claim":
{ Args: { "p_limit"?: number }; Returns: {
              "attempts": number,"display_name": string,"email": string,"id": string,"items": Json,"prefs": Json,"user_id": string
            }[]
                           },
"email_digest_result":
{ Args: { "p_error": string,"p_give_up"?: boolean,"p_id": string,"p_ok": boolean,"p_requeue"?: boolean,"p_skipped"?: boolean }; Returns: undefined
                           },
"email_unsubscribe":
{ Args: { "p_user": string }; Returns: undefined
                           },
"form_summary":
{ Args: { "p_form": string }; Returns: Json
                           },
"form_ticket_create":
{ Args: { "p": Json,"p_response": string }; Returns: {
              "assignee_id": string | null,
"completed_at": string | null,
"created_at": string,
"created_via": string | null,
"deleted_at": string | null,
"description": Json | null,
"description_text": string | null,
"due_date": string | null,
"estimate_hours": number | null,
"form_id": string | null,
"form_response_id": string | null,
"id": string,
"is_blocked": boolean,
"milestone_id": string | null,
"number": number,
"parent_id": string | null,
"pr_url": string | null,
"priority": Database["public"]['Enums']["priority"],
"priority_id": string | null,
"project_id": string,
"rank": string,
"reporter_id": string | null,
"search_vector": unknown,
"sprint_id": string | null,
"start_date": string | null,
"status_id": string,
"story_points": number | null,
"title": string,
"type_id": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "work_items"
        isOneToOne: true
        isSetofReturn: false
      } },
"github_connections_list":
{ Args: { "p_project": string }; Returns: Json
                           },
"github_create_connection":
{ Args: { "p_done_on_fixes"?: boolean,"p_move_to_done"?: boolean,"p_name"?: string,"p_project": string,"p_provider"?: string }; Returns: Json
                           },
"github_ingest":
{ Args: { "p_action": string,"p_connection": string,"p_delivery": string,"p_event": string,"p_message"?: string,"p_refs": Json,"p_repo": string }; Returns: Json
                           },
"github_ingest_inner":
{ Args: { "p_action": string,"p_connection": string,"p_delivery": string,"p_event": string,"p_message"?: string,"p_refs": Json,"p_repo": string }; Returns: Json
                           },
"github_rotate_secret":
{ Args: { "p_connection": string }; Returns: string
                           },
"github_webhook_secret":
{ Args: { "p_connection": string }; Returns: {
              "project_id": string,"provider": string,"secret": string
            }[]
                           },
"hit_rate_limit":
{ Args: { "p_key": string,"p_limit": number,"p_window_seconds": number }; Returns: boolean
                           },
"item_create_defaults":
{ Args: { "p_project": string }; Returns: Json
                           },
"item_form_source":
{ Args: { "p_item": string }; Returns: Json
                           },
"item_git_refs_list":
{ Args: { "p_item": string }; Returns: Json
                           },
"item_work_time":
{ Args: { "p_item": string }; Returns: {
              "done_at": string,"in_progress": boolean,"minutes": number,"started_at": string,"time_zone": string
            }[]
                           },
"items_etag":
{ Args: { "p_project": string }; Returns: string
                           },
"mcp_my_access":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mcp_resolve_app_token":
{ Args: { "p_hash": string }; Returns: Json
                           },
"mcp_resolve_token":
{ Args: { "p_hash": string }; Returns: Json
                           },
"mcp_token_counts":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"media_deletable":
{ Args: { "p_ids": (string)[] }; Returns: {
              "file_path": string,"id": string,"size": number,"thumb_path": string
            }[]
                           },
"media_list":
{ Args: { "p"?: Json }; Returns: Json
                           },
"my_permissions":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"my_project_permissions":
{ Args: { "p_project": string }; Returns: (string)[]
                           },
"my_project_role":
{ Args: { "p_project": string }; Returns: Database["public"]['Enums']["project_role"]
                           },
"my_projects":
{ Args: { "p_include_archived"?: boolean }; Returns: {
              "archived_at": string,"color": string,"description": string,"estimate_type": Database["public"]['Enums']["estimate_type"],"icon": string,"id": string,"key": string,"lead_id": string,"method": Database["public"]['Enums']["project_method"],"my_role": Database["public"]['Enums']["project_role"],"name": string,"point_scale": (number)[],"sprint_days": number,"updated_at": string,"version": number,"visibility": Database["public"]['Enums']["visibility"]
            }[]
                           },
"my_space_role":
{ Args: { "p_space": string }; Returns: Database["public"]['Enums']["project_role"]
                           },
"my_spaces":
{ Args: Record<PropertyKey, never>; Returns: {
              "description": string,"icon": string,"id": string,"my_role": Database["public"]['Enums']["project_role"],"name": string,"updated_at": string,"version": number,"visibility": Database["public"]['Enums']["visibility"]
            }[]
                           },
"my_work_etag":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"notification_claim":
{ Args: { "p_limit"?: number }; Returns: {
              "attempts": number,"channel_id": string,"event": string,"id": string,"kind": string,"payload": Json,"signing_secret_sealed": string,"url_sealed": string
            }[]
                           },
"notification_cleanup":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"notification_result":
{ Args: { "p_error": string,"p_give_up"?: boolean,"p_id": string,"p_ok": boolean,"p_status": number }; Returns: undefined
                           },
"notify_mentions":
{ Args: { "p_entity_id": string,"p_entity_type": string,"p_user_ids": (string)[] }; Returns: number
                           },
"oauth_grant_create":
{ Args: { "p_app_name": string,"p_client": string,"p_code_challenge": string,"p_code_hash": string,"p_redirect_host": string,"p_redirect_uri": string,"p_resource": string,"p_scopes": (string)[],"p_user": string }; Returns: string
                           },
"oauth_grant_revoke":
{ Args: { "p_id": string }; Returns: boolean
                           },
"oauth_grant_revoke_internal":
{ Args: { "p_id": string,"p_reason": string }; Returns: boolean
                           },
"oauth_grants_revoke_mine":
{ Args: { "p_reason": string }; Returns: number
                           },
"oauth_purge_expired":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"person_report":
{ Args: { "p_from"?: string,"p_group"?: string,"p_to"?: string,"p_user": string,"p_where"?: Json }; Returns: Json
                           },
"planning_backlog":
{ Args: { "p_key": string }; Returns: Json
                           },
"planning_board":
{ Args: { "p_filters"?: Json,"p_key": string,"p_sprint"?: string }; Returns: Json
                           },
"planning_burndown":
{ Args: { "p_sprint": string }; Returns: Json
                           },
"planning_card_json":
{ Args: { "c": Omit<Database["public"]['Views']["planning_cards"]['Row'], Database["public"]['Views']["planning_cards"]['ComputedFields']>,"p_key": string }; Returns: Json
                           },
"planning_complete_sprint":
{ Args: { "p_sprint": string,"p_target"?: string }; Returns: Json
                           },
"planning_create_sprint":
{ Args: { "p"?: Json,"p_project": string }; Returns: {
              "capacity_points": number | null,
"completed_at": string | null,
"created_at": string,
"end_at": string | null,
"goal": string | null,
"id": string,
"name": string,
"project_id": string,
"start_at": string | null,
"started_at": string | null,
"state": Database["public"]['Enums']["sprint_state"],
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "sprints"
        isOneToOne: true
        isSetofReturn: false
      } },
"planning_epics":
{ Args: { "p_project": string }; Returns: Json
                           },
"planning_meta":
{ Args: { "p_project": string }; Returns: Json
                           },
"planning_milestone":
{ Args: { "p_id": string }; Returns: Json
                           },
"planning_milestone_json":
{ Args: { "m": Omit<Database["public"]['Tables']["milestones"]['Row'], Database["public"]['Tables']["milestones"]['ComputedFields']> }; Returns: Json
                           },
"planning_milestones":
{ Args: { "p_project": string }; Returns: Json
                           },
"planning_project":
{ Args: { "p_key": string }; Returns: {
              "archived_at": string,"color": string,"estimate_type": Database["public"]['Enums']["estimate_type"],"icon": string,"id": string,"key": string,"method": Database["public"]['Enums']["project_method"],"my_role": Database["public"]['Enums']["project_role"],"name": string,"point_scale": (number)[],"sprint_days": number
            }[]
                           },
"planning_rank_neighbours":
{ Args: { "p_after": string,"p_before": string,"p_item": string }; Returns: Json
                           },
"planning_sprint_json":
{ Args: { "s": Omit<Database["public"]['Tables']["sprints"]['Row'], Database["public"]['Tables']["sprints"]['ComputedFields']> }; Returns: Json
                           },
"planning_sprints":
{ Args: { "p_project": string }; Returns: Json
                           },
"planning_start_sprint":
{ Args: { "p_end"?: string,"p_sprint": string,"p_start"?: string }; Returns: {
              "capacity_points": number | null,
"completed_at": string | null,
"created_at": string,
"end_at": string | null,
"goal": string | null,
"id": string,
"name": string,
"project_id": string,
"start_at": string | null,
"started_at": string | null,
"state": Database["public"]['Enums']["sprint_state"],
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "sprints"
        isOneToOne: true
        isSetofReturn: false
      } },
"planning_velocity":
{ Args: { "p_project": string }; Returns: Json
                           },
"portal_project":
{ Args: { "p_key": string }; Returns: Json
                           },
"portal_projects":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"project_activity":
{ Args: { "p_before_at"?: string,"p_before_id"?: string,"p_limit"?: number,"p_project": string }; Returns: Json
                           },
"project_by_key":
{ Args: { "p_key": string }; Returns: {
              "archived_at": string | null,
"automations_paused": boolean,
"client_portal_enabled": boolean,
"color": string | null,
"created_at": string,
"created_by": string | null,
"deleted_at": string | null,
"description": string | null,
"estimate_type": Database["public"]['Enums']["estimate_type"],
"icon": string | null,
"id": string,
"key": string,
"lead_id": string | null,
"method": Database["public"]['Enums']["project_method"],
"name": string,
"point_scale": (number)[],
"sprint_days": number,
"updated_at": string,
"version": number,
"visibility": Database["public"]['Enums']["visibility"]
            }[]
                          SetofOptions: {
        from: "*"
        to: "projects"
        isOneToOne: false
        isSetofReturn: true
      } },
"project_detail":
{ Args: { "p_key": string }; Returns: Json
                           },
"project_forms":
{ Args: { "p_project": string }; Returns: {
              "id": string,"tickets": number,"title": string
            }[]
                           },
"project_overview":
{ Args: { "p_project": string }; Returns: Json
                           },
"project_ref":
{ Args: { "p_key": string }; Returns: {
              "archived_at": string,"deleted_at": string,"id": string,"key": string,"my_role": Database["public"]['Enums']["project_role"],"version": number,"via_alias": boolean
            }[]
                           },
"project_summary":
{ Args: { "p_project": string }; Returns: Json
                           },
"projects_overview":
{ Args: Record<PropertyKey, never>; Returns: {
              "archived_at": string,"color": string,"created_at": string,"deleted_at": string,"description": string,"done_count": number,"icon": string,"id": string,"key": string,"lead_avatar": string,"lead_id": string,"lead_name": string,"member_count": number,"method": Database["public"]['Enums']["project_method"],"my_role": Database["public"]['Enums']["project_role"],"name": string,"open_count": number,"total_count": number,"updated_at": string,"version": number,"visibility": Database["public"]['Enums']["visibility"]
            }[]
                           },
"quick_search":
{ Args: { "lim"?: number,"q": string }; Returns: Json
                           },
"recovery_codes_replace":
{ Args: { "p_hashes": (string)[],"p_user": string }; Returns: number
                           },
"recovery_revoke_access":
{ Args: { "p_user": string }; Returns: Json
                           },
"register_push_subscription":
{ Args: { "p_auth": string,"p_endpoint": string,"p_p256dh": string,"p_user_agent": string }; Returns: string
                           },
"reorder_project_config":
{ Args: { "p_ids": (string)[],"p_kind": string,"p_project": string }; Returns: number
                           },
"roles_usage":
{ Args: Record<PropertyKey, never>; Returns: {
              "invites": number,"members": number,"people": number,"role_id": string
            }[]
                           },
"save_doc":
{ Args: { "p_content": Json,"p_doc": string,"p_restored_from"?: string,"p_snapshot"?: string,"p_state": string,"p_text": string,"p_title": string,"p_version": number }; Returns: Json
                           },
"set_notification_prefs":
{ Args: { "p": Json }; Returns: Json
                           },
"snapshot_sprint":
{ Args: { "p_sprint": string }; Returns: undefined
                           },
"space_detail":
{ Args: { "p_space": string }; Returns: Json
                           },
"spaces_overview":
{ Args: Record<PropertyKey, never>; Returns: {
              "archived_at": string,"deleted_at": string,"description": string,"doc_count": number,"icon": string,"id": string,"last_edited_at": string,"member_count": number,"my_role": Database["public"]['Enums']["project_role"],"name": string,"updated_at": string,"version": number,"visibility": Database["public"]['Enums']["visibility"]
            }[]
                           },
"start_sprint":
{ Args: { "p_end": string,"p_sprint": string,"p_start": string }; Returns: {
              "capacity_points": number | null,
"completed_at": string | null,
"created_at": string,
"end_at": string | null,
"goal": string | null,
"id": string,
"name": string,
"project_id": string,
"start_at": string | null,
"started_at": string | null,
"state": Database["public"]['Enums']["sprint_state"],
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "sprints"
        isOneToOne: true
        isSetofReturn: false
      } },
"storage_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"submit_form_response":
{ Args: { "p_answers": Json,"p_form": string,"p_ip_hash"?: string,"p_meta"?: Json,"p_source"?: string,"p_user": string }; Returns: {
              "answers": Json,
"created_at": string,
"form_id": string,
"id": string,
"ip_hash": string | null,
"number": number,
"source": string,
"source_meta": Json,
"submitted_by": string | null,
"ticket_created_at": string | null,
"ticket_created_by": string | null,
"work_item_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "form_responses"
        isOneToOne: true
        isSetofReturn: false
      } },
"teams_overview":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"touch_recent":
{ Args: { "p_kind": string,"p_target": string }; Returns: undefined
                           },
"trash_doc":
{ Args: { "p_doc": string,"p_trash": boolean }; Returns: number
                           },
"trash_purge":
{ Args: { "p_days"?: number }; Returns: Json
                           },
"trash_purge_claim":
{ Args: { "p_hours"?: number }; Returns: boolean
                           },
"trash_purge_files":
{ Args: { "p_days"?: number }; Returns: {
              "path": string
            }[]
                           },
"usage_active_counts":
{ Args: { "p_day": string }; Returns: {
              "d1": number,"d30": number,"d7": number,"source": string
            }[]
                           },
"usage_clear":
{ Args: { "p_before"?: string }; Returns: undefined
                           },
"usage_snapshot":
{ Args: { "p_day": string }; Returns: Json
                           },
"usage_track":
{ Args: { "p_active"?: Json,"p_events": Json }; Returns: undefined
                           },
"weekly_email_claim":
{ Args: { "p_limit"?: number }; Returns: {
              "display_name": string,"email": string,"highlights": Json,"user_id": string,"week": string
            }[]
                           },
"weekly_email_result":
{ Args: { "p_error"?: string,"p_give_up"?: boolean,"p_ok": boolean,"p_requeue"?: boolean,"p_user": string,"p_week": string }; Returns: undefined
                           },
"wql_comments":
{ Args: { "r": Omit<Database["public"]['Views']["work_item_list"]['Row'], Database["public"]['Views']["work_item_list"]['ComputedFields']> }; Returns: unknown
                           },
"wql_custom":
{ Args: { "r": Omit<Database["public"]['Views']["work_item_list"]['Row'], Database["public"]['Views']["work_item_list"]['ComputedFields']> }; Returns: string
                           },
"wql_description":
{ Args: { "r": Omit<Database["public"]['Views']["work_item_list"]['Row'], Database["public"]['Views']["work_item_list"]['ComputedFields']> }; Returns: string
                           },
"wql_parent_key":
{ Args: { "r": Omit<Database["public"]['Views']["work_item_list"]['Row'], Database["public"]['Views']["work_item_list"]['ComputedFields']> }; Returns: string
                           },
"wql_text":
{ Args: { "r": Omit<Database["public"]['Tables']["forms"]['Row'], Database["public"]['Tables']["forms"]['ComputedFields']> }; Returns: string
                           },
"wql_watchers":
{ Args: { "r": Omit<Database["public"]['Views']["work_item_list"]['Row'], Database["public"]['Views']["work_item_list"]['ComputedFields']> }; Returns: (string)[]
                           }
          }
          Enums: {
            "estimate_type": "points"|"none","field_kind": "text"|"number"|"select"|"multi_select"|"date"|"person"|"url"|"checkbox","git_ref_kind": "commit"|"pr"|"branch","link_kind": "blocks"|"relates"|"duplicates","milestone_state": "open"|"done"|"cancelled","priority": "none"|"low"|"medium"|"high"|"urgent","project_method": "scrum"|"kanban","project_role": "admin"|"member"|"viewer","sprint_state": "planned"|"active"|"closed","status_category": "todo"|"in_progress"|"done","type_level": "epic"|"standard"|"subtask","visibility": "private"|"workspace","workspace_role": "owner"|"admin"|"member"|"guest"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "estimate_type": ["points", "none"],"field_kind": ["text", "number", "select", "multi_select", "date", "person", "url", "checkbox"],"git_ref_kind": ["commit", "pr", "branch"],"link_kind": ["blocks", "relates", "duplicates"],"milestone_state": ["open", "done", "cancelled"],"priority": ["none", "low", "medium", "high", "urgent"],"project_method": ["scrum", "kanban"],"project_role": ["admin", "member", "viewer"],"sprint_state": ["planned", "active", "closed"],"status_category": ["todo", "in_progress", "done"],"type_level": ["epic", "standard", "subtask"],"visibility": ["private", "workspace"],"workspace_role": ["owner", "admin", "member", "guest"]
          }
        }
} as const
