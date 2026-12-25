"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { requirePublicGalleryAccess } from "./gallery-core";
import type { GalleryProof, ProofCommand } from "@/types/gallery-proof";
import { isValidUUID } from "@/types/gallery";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function customerProof(id: string, url: string, token: string, command: ProofCommand) {
  try {
    const db = await createAdminClient();
    const { gallery } = await requirePublicGalleryAccess(db, url, token, id, "select");
    const payload: Record<string, unknown> = {
      access: gallery.access_version,
      link: gallery.share_link_id,
      linkVersion: gallery.share_link_access_version,
    };
    switch (command.action) {
      case "submit":
        if (!isValidUUID(command.request)) throw new Error();
        payload.request = command.request;
        payload.draft = command.draft;
        break;
      case "request_change":
        payload.batch = command.batch;
        break;
      case "select":
      case "note":
        payload.image=command.image;
        payload.revision=command.revision;
        if(command.action==="select"){
          if(typeof command.selected!=="boolean") throw new Error();
          payload.selected=command.selected;
        } else {
          payload.client=command.client.trim().slice(0,100);
          payload.author=command.author.trim()||"Khách";
          payload.content=command.content.trim();
        }
        break;
      case "swap":
        payload.revision=command.revision;
        payload.in = command.in;
        payload.out = command.out;
        break;
      case "review":
        break;
      default:
        throw new Error();
    }
    const { data, error } = await (db as SupabaseClient).rpc("gallery_proof", {
      p_gallery: id, p_action: command.action, p_payload: payload,
    });
    if (error || !data) return { error: error?.code === "P0001" ? error.message : "Chưa xác nhận được kết quả. Hãy kiểm tra lại." };
    return { proof: data as GalleryProof };
  } catch {
    return { error: "Phiên chọn ảnh không hợp lệ. Vui lòng mở lại album." };
  }
}
