"use client";

import { useState } from "react";
import { Eye, EyeOff, X, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CompactDialog } from "@/components/ui/compact-dialog";
import { Input } from "@/components/ui/input";
import { verifyGalleryPassword } from "@/app/actions/gallery-public-actions";
import type { Gallery } from "@/types/gallery";

const STORAGE_KEY_PREFIX = "gallery_access_";

interface HeartPasswordModalProps {
  isOpen: boolean;
  galleryId: string;
  accessUrl: string;
  galleryTitle?: string | null;
  onClose: () => void;
  onUnlocked: (gallery: Gallery) => void;
}

export default function HeartPasswordModal({
  isOpen,
  galleryId,
  accessUrl,
  onClose,
  onUnlocked,
}: HeartPasswordModalProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError("Vui lòng nhập mật khẩu để chọn ảnh.");
      return;
    }

    setLoading(true);
    setError("");
    const res = await verifyGalleryPassword(galleryId, password.trim(), accessUrl).catch(()=>({success:false as const,error:"Chưa kết nối được studio. Vui lòng thử lại."}));
    setLoading(false);

    if (!res.success) {
      setError(res.error || "Mật khẩu không đúng.");
      return;
    }

    if (res.data.accessToken) {
      try {sessionStorage.setItem(STORAGE_KEY_PREFIX + galleryId, res.data.accessToken)} catch { /* In-memory access still works. */ }
    }
    setPassword("");
    onUnlocked(res.data);
    onClose();
  };


  return <CompactDialog title="Mật khẩu chọn ảnh" close={onClose}>
    <form onSubmit={handleSubmit} className="client-auth"><Button variant="icon" type="button" aria-label="Đóng" className="client-dismiss" disabled={loading} onClick={onClose}><X size={19}/></Button><h2>Mật khẩu chọn ảnh</h2>
      <div className="relative">
        <Input unstyled autoFocus required type={showPassword?"text":"password"} autoComplete="off"
          aria-label="Mật khẩu chọn ảnh" placeholder="Nhập mật khẩu" value={password}
          className="w-full pr-12 text-base" onChange={e=>{setPassword(e.target.value);setError("")}}/>
        <Button variant="icon" className="absolute inset-y-0 right-0 my-auto min-h-11 min-w-11"
          aria-label={showPassword?"Ẩn mật khẩu":"Hiện mật khẩu"} onClick={()=>setShowPassword(v=>!v)}>
          {showPassword?<EyeOff size={18}/>:<Eye size={18}/>}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <Button className="w-full" type="submit" loading={loading} aria-label="Xác nhận">Xác nhận <ArrowRight size={15} aria-hidden="true"/></Button>
    </form>
  </CompactDialog>;
}
