
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "activity_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"after": Json | null,"before": Json | null,"created_at": string,"entity_id": string | null,"entity_type": string,"id": string,"ip_hash": string | null,"project_id": string | null,"space_id": string | null,"summary": string | null,"work_item_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"after"?: Json | null,"before"?: Json | null,"created_at"?: string,"entity_id"?: string | null,"entity_type": string,"id"?: string,"ip_hash"?: string | null,"project_id"?: string | null,"space_id"?: string | null,"summary"?: string | null,"work_item_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"after"?: Json | null,"before"?: Json | null,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string,"id"?: string,"ip_hash"?: string | null,"project_id"?: string | null,"space_id"?: string | null,"summary"?: string | null,"work_item_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"attachments": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"doc_id": string | null,"file_name": string,"file_path": string,"height": number | null,"id": string,"mime": string,"size": number,"status": string,"thumb_path": string | null,"updated_at": string,"uploaded_by": string | null,"version": number,"width": number | null,"work_item_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"doc_id"?: string | null,"file_name": string,"file_path": string,"height"?: number | null,"id"?: string,"mime": string,"size": number,"status"?: string,"thumb_path"?: string | null,"updated_at"?: string,"uploaded_by"?: string | null,"version"?: number,"width"?: number | null,"work_item_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"doc_id"?: string | null,"file_name"?: string,"file_path"?: string,"height"?: number | null,"id"?: string,"mime"?: string,"size"?: number,"status"?: string,"thumb_path"?: string | null,"updated_at"?: string,"uploaded_by"?: string | null,"version"?: number,"width"?: number | null,"work_item_id"?: string | null
                  }
                  Relationships: [
                    {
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
                },"comments": {
                  Row: {
                    "author_id": string,"body": NonNullable<Json>,"body_text": string | null,"created_at": string,"deleted_at": string | null,"edited_at": string | null,"id": string,"updated_at": string,"version": number,"work_item_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body": NonNullable<Json>,"body_text"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"edited_at"?: string | null,"id"?: string,"updated_at"?: string,"version"?: number,"work_item_id": string
                  }
                  Update: {
                    "author_id"?: string,"body"?: NonNullable<Json>,"body_text"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"edited_at"?: string | null,"id"?: string,"updated_at"?: string,"version"?: number,"work_item_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "comments_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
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
                    "created_at": string,"id": string,"kind": Database["public"]['Enums']["field_kind"],"name": string,"options": NonNullable<Json>,"position": number,"project_id": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["field_kind"],"name": string,"options"?: NonNullable<Json>,"position"?: number,"project_id": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["field_kind"],"name"?: string,"options"?: NonNullable<Json>,"position"?: number,"project_id"?: string,"updated_at"?: string,"version"?: number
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
                },"doc_links": {
                  Row: {
                    "created_at": string,"created_by": string | null,"doc_id": string,"work_item_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"doc_id": string,"work_item_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"doc_id"?: string,"work_item_id"?: string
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
                    "author_id": string | null,"content": Json | null,"created_at": string,"doc_id": string,"id": string,"name": string | null,"title": string,"ydoc_state": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"content"?: Json | null,"created_at"?: string,"doc_id": string,"id"?: string,"name"?: string | null,"title": string,"ydoc_state"?: string | null
                  }
                  Update: {
                    "author_id"?: string | null,"content"?: Json | null,"created_at"?: string,"doc_id"?: string,"id"?: string,"name"?: string | null,"title"?: string,"ydoc_state"?: string | null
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
                },"invites": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"created_by": string,"email": string | null,"expires_at": string,"id": string,"project_ids": (string)[],"revoked_at": string | null,"role": Database["public"]['Enums']["workspace_role"],"token_hash": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"created_by": string,"email"?: string | null,"expires_at"?: string,"id"?: string,"project_ids"?: (string)[],"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["workspace_role"],"token_hash": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"created_by"?: string,"email"?: string | null,"expires_at"?: string,"id"?: string,"project_ids"?: (string)[],"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["workspace_role"],"token_hash"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    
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
                },"notifications": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"entity_id": string,"entity_type": string,"id": string,"kind": string,"read_at": string | null,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"entity_id": string,"entity_type": string,"id"?: string,"kind": string,"read_at"?: string | null,"title": string,"user_id": string
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"entity_id"?: string,"entity_type"?: string,"id"?: string,"kind"?: string,"read_at"?: string | null,"title"?: string,"user_id"?: string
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
                },"profiles": {
                  Row: {
                    "avatar_path": string | null,"created_at": string,"date_format": string | null,"deactivated_at": string | null,"display_name": string,"email": string,"time_zone": string,"updated_at": string,"user_id": string,"version": number,"workspace_role": Database["public"]['Enums']["workspace_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"created_at"?: string,"date_format"?: string | null,"deactivated_at"?: string | null,"display_name": string,"email": string,"time_zone"?: string,"updated_at"?: string,"user_id": string,"version"?: number,"workspace_role"?: Database["public"]['Enums']["workspace_role"]
                  }
                  Update: {
                    "avatar_path"?: string | null,"created_at"?: string,"date_format"?: string | null,"deactivated_at"?: string | null,"display_name"?: string,"email"?: string,"time_zone"?: string,"updated_at"?: string,"user_id"?: string,"version"?: number,"workspace_role"?: Database["public"]['Enums']["workspace_role"]
                  }
                  Relationships: [
                    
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
                    "created_at": string,"id": string,"project_id": string,"role": Database["public"]['Enums']["project_role"],"team_id": string | null,"updated_at": string,"user_id": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"project_id": string,"role"?: Database["public"]['Enums']["project_role"],"team_id"?: string | null,"updated_at"?: string,"user_id"?: string | null,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"project_id"?: string,"role"?: Database["public"]['Enums']["project_role"],"team_id"?: string | null,"updated_at"?: string,"user_id"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_members_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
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
                },"projects": {
                  Row: {
                    "archived_at": string | null,"color": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"description": string | null,"estimate_type": Database["public"]['Enums']["estimate_type"],"icon": string | null,"id": string,"key": string,"lead_id": string | null,"method": Database["public"]['Enums']["project_method"],"name": string,"point_scale": (number)[],"sprint_days": number,"updated_at": string,"version": number,"visibility": Database["public"]['Enums']["visibility"]
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"color"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string | null,"estimate_type"?: Database["public"]['Enums']["estimate_type"],"icon"?: string | null,"id"?: string,"key": string,"lead_id"?: string | null,"method"?: Database["public"]['Enums']["project_method"],"name": string,"point_scale"?: (number)[],"sprint_days"?: number,"updated_at"?: string,"version"?: number,"visibility"?: Database["public"]['Enums']["visibility"]
                  }
                  Update: {
                    "archived_at"?: string | null,"color"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string | null,"estimate_type"?: Database["public"]['Enums']["estimate_type"],"icon"?: string | null,"id"?: string,"key"?: string,"lead_id"?: string | null,"method"?: Database["public"]['Enums']["project_method"],"name"?: string,"point_scale"?: (number)[],"sprint_days"?: number,"updated_at"?: string,"version"?: number,"visibility"?: Database["public"]['Enums']["visibility"]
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
                },"saved_views": {
                  Row: {
                    "columns": NonNullable<Json>,"created_at": string,"filters": NonNullable<Json>,"id": string,"name": string,"owner_id": string,"project_id": string | null,"shared": boolean,"updated_at": string,"version": number,"view_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "columns"?: NonNullable<Json>,"created_at"?: string,"filters"?: NonNullable<Json>,"id"?: string,"name": string,"owner_id": string,"project_id"?: string | null,"shared"?: boolean,"updated_at"?: string,"version"?: number,"view_type"?: string
                  }
                  Update: {
                    "columns"?: NonNullable<Json>,"created_at"?: string,"filters"?: NonNullable<Json>,"id"?: string,"name"?: string,"owner_id"?: string,"project_id"?: string | null,"shared"?: boolean,"updated_at"?: string,"version"?: number,"view_type"?: string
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
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"description": string | null,"icon": string | null,"id": string,"name": string,"updated_at": string,"version": number,"visibility": Database["public"]['Enums']["visibility"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string | null,"icon"?: string | null,"id"?: string,"name": string,"updated_at"?: string,"version"?: number,"visibility"?: Database["public"]['Enums']["visibility"]
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string | null,"icon"?: string | null,"id"?: string,"name"?: string,"updated_at"?: string,"version"?: number,"visibility"?: Database["public"]['Enums']["visibility"]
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
                    "created_at": string,"team_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"team_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"team_id"?: string,"user_id"?: string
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
                    "assignee_id": string | null,"completed_at": string | null,"created_at": string,"deleted_at": string | null,"description": Json | null,"description_text": string | null,"due_date": string | null,"id": string,"is_blocked": boolean,"milestone_id": string | null,"number": number,"parent_id": string | null,"pr_url": string | null,"priority": Database["public"]['Enums']["priority"],"project_id": string,"rank": string,"reporter_id": string | null,"search_vector": unknown,"sprint_id": string | null,"start_date": string | null,"status_id": string,"story_points": number | null,"title": string,"type_id": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_id"?: string | null,"completed_at"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"description"?: Json | null,"description_text"?: string | null,"due_date"?: string | null,"id"?: string,"is_blocked"?: boolean,"milestone_id"?: string | null,"number": number,"parent_id"?: string | null,"pr_url"?: string | null,"priority"?: Database["public"]['Enums']["priority"],"project_id": string,"rank": string,"reporter_id"?: string | null,"search_vector"?: never,"sprint_id"?: string | null,"start_date"?: string | null,"status_id": string,"story_points"?: number | null,"title": string,"type_id": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "assignee_id"?: string | null,"completed_at"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"description"?: Json | null,"description_text"?: string | null,"due_date"?: string | null,"id"?: string,"is_blocked"?: boolean,"milestone_id"?: string | null,"number"?: number,"parent_id"?: string | null,"pr_url"?: string | null,"priority"?: Database["public"]['Enums']["priority"],"project_id"?: string,"rank"?: string,"reporter_id"?: string | null,"search_vector"?: never,"sprint_id"?: string | null,"start_date"?: string | null,"status_id"?: string,"story_points"?: number | null,"title"?: string,"type_id"?: string,"updated_at"?: string,"version"?: number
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
                    "created_at": string,"date_format": string,"default_point_scale": (number)[],"default_sprint_days": number,"id": number,"installed_version": string | null,"logo_path": string | null,"name": string,"onboarded": boolean,"require_mfa": boolean,"skipped_version": string | null,"smtp_config": Json | null,"updated_at": string,"version": number,"week_start": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"date_format"?: string,"default_point_scale"?: (number)[],"default_sprint_days"?: number,"id"?: number,"installed_version"?: string | null,"logo_path"?: string | null,"name"?: string,"onboarded"?: boolean,"require_mfa"?: boolean,"skipped_version"?: string | null,"smtp_config"?: Json | null,"updated_at"?: string,"version"?: number,"week_start"?: number
                  }
                  Update: {
                    "created_at"?: string,"date_format"?: string,"default_point_scale"?: (number)[],"default_sprint_days"?: number,"id"?: number,"installed_version"?: string | null,"logo_path"?: string | null,"name"?: string,"onboarded"?: boolean,"require_mfa"?: boolean,"skipped_version"?: string | null,"smtp_config"?: Json | null,"updated_at"?: string,"version"?: number,"week_start"?: number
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
                    "actor_avatar_path": string | null,"actor_id": string | null,"actor_name": string | null,"created_at": string,"doc_space_id": string | null,"entity_id": string,"entity_type": string,"id": string,"item_number": number | null,"item_title": string | null,"kind": string,"project_key": string | null,"read_at": string | null,"title": string,"user_id": string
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
                    "assignee_id": string | null,"category": Database["public"]['Enums']["status_category"],"children": number,"children_done": number,"completed_at": string | null,"due_date": string | null,"id": string,"is_blocked": boolean,"label_ids": (string)[],"milestone_id": string | null,"number": number,"parent_id": string | null,"priority": Database["public"]['Enums']["priority"],"project_id": string,"rank": string,"sprint_id": string | null,"start_date": string | null,"status_id": string,"story_points": number | null,"title": string,"type_id": string,"type_level": Database["public"]['Enums']["type_level"],"updated_at": string,"version": number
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
                    "assignee_id": string | null,"children": number | null,"children_done": number | null,"completed_at": string | null,"created_at": string,"deleted_at": string | null,"due_date": string | null,"id": string,"is_blocked": boolean,"key": string | null,"label_ids": (string)[],"milestone_id": string | null,"number": number,"parent_id": string | null,"pr_url": string | null,"priority": Database["public"]['Enums']["priority"],"project_active": boolean | null,"project_color": string | null,"project_icon": string | null,"project_id": string,"project_key": string,"project_name": string,"rank": string,"reporter_id": string | null,"search_vector": unknown,"sprint_id": string | null,"sprint_state": Database["public"]['Enums']["sprint_state"] | null,"start_date": string | null,"status_category": Database["public"]['Enums']["status_category"],"status_id": string,"status_position": number,"story_points": number | null,"title": string,"type_id": string,"updated_at": string,"version": number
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
            "change_project_key":
{ Args: { "p_key": string,"p_project": string }; Returns: {
              "archived_at": string | null,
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
"create_project":
{ Args: { "p": Json }; Returns: {
              "archived_at": string | null,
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
"create_work_item":
{ Args: { "p": Json }; Returns: {
              "assignee_id": string | null,
"completed_at": string | null,
"created_at": string,
"deleted_at": string | null,
"description": Json | null,
"description_text": string | null,
"due_date": string | null,
"id": string,
"is_blocked": boolean,
"milestone_id": string | null,
"number": number,
"parent_id": string | null,
"pr_url": string | null,
"priority": Database["public"]['Enums']["priority"],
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
"delete_item_type":
{ Args: { "p_target"?: string,"p_type": string }; Returns: number
                           },
"delete_status":
{ Args: { "p_status": string,"p_target"?: string }; Returns: number
                           },
"hit_rate_limit":
{ Args: { "p_key": string,"p_limit": number,"p_window_seconds": number }; Returns: boolean
                           },
"item_create_defaults":
{ Args: { "p_project": string }; Returns: Json
                           },
"items_etag":
{ Args: { "p_project": string }; Returns: string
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
"notify_mentions":
{ Args: { "p_entity_id": string,"p_entity_type": string,"p_user_ids": (string)[] }; Returns: number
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
"project_activity":
{ Args: { "p_before_at"?: string,"p_before_id"?: string,"p_limit"?: number,"p_project": string }; Returns: Json
                           },
"project_by_key":
{ Args: { "p_key": string }; Returns: {
              "archived_at": string | null,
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
"reorder_project_config":
{ Args: { "p_ids": (string)[],"p_kind": string,"p_project": string }; Returns: number
                           },
"snapshot_sprint":
{ Args: { "p_sprint": string }; Returns: undefined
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
      } }
          }
          Enums: {
            "estimate_type": "points"|"none","field_kind": "text"|"number"|"select"|"multi_select"|"date"|"person"|"url"|"checkbox","link_kind": "blocks"|"relates"|"duplicates","milestone_state": "open"|"done"|"cancelled","priority": "none"|"low"|"medium"|"high"|"urgent","project_method": "scrum"|"kanban","project_role": "admin"|"member"|"viewer","sprint_state": "planned"|"active"|"closed","status_category": "todo"|"in_progress"|"done","type_level": "epic"|"standard"|"subtask","visibility": "private"|"workspace","workspace_role": "owner"|"admin"|"member"|"guest"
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
            "estimate_type": ["points", "none"],"field_kind": ["text", "number", "select", "multi_select", "date", "person", "url", "checkbox"],"link_kind": ["blocks", "relates", "duplicates"],"milestone_state": ["open", "done", "cancelled"],"priority": ["none", "low", "medium", "high", "urgent"],"project_method": ["scrum", "kanban"],"project_role": ["admin", "member", "viewer"],"sprint_state": ["planned", "active", "closed"],"status_category": ["todo", "in_progress", "done"],"type_level": ["epic", "standard", "subtask"],"visibility": ["private", "workspace"],"workspace_role": ["owner", "admin", "member", "guest"]
          }
        }
} as const
