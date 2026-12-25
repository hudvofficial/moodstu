"use client";

import {createPortal} from "react-dom";
import {galleryHandoffState} from "@/app/actions/gallery-proof-staff";
import {CompactDialog} from "@/components/ui/compact-dialog";
import {ClipboardCheck} from "lucide-react";
import { useMemo, useRef,useState,useEffect } from "react";
import Link from "next/link";
import {
  Camera,
  CircleCheck,
  Eye,
  EyeOff,
  Globe,
  Heart,
  MessageCircle,
  Star,
  ArrowLeft,
} from "lucide-react";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import ProofPanel from "./proof-panel";
import { type StatItem } from "@/components/ui/stats-bar";
import GallerySortDropdown, { type SortOption } from "./gallery-sort-dropdown";
import type { GalleryAlbum } from "@/app/actions/gallery-album-actions";
import { type FileFilter, type StatsFilter, FOLDER_LABELS, type ImageGroup } from "./gallery-helpers";
import type { GalleryImage, GallerySummary } from "@/types/gallery";
import { useScrollDirection } from "@/hooks/use-scroll-direction";
import { useScrollContainer } from "@/contexts/scroll-container";
import { cn } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { GalleryFilterTabs, GalleryDesktopFilterGroup, DesktopFilterDivider } from "./gallery-toolbar-filters";
import {
  ActionButton,
  ViewModeToggle,
  GalleryMoreMenu,
  AlbumCreateInput,
} from "./gallery-toolbar-actions";

// ------------------------------------------------------------
// GalleryToolbar - Main toolbar orchestrator
// Sub-components extracted to:
//   gallery-toolbar-stats.tsx (MobilePrimaryStatCard, MobileSecondaryStatChip)
//   gallery-toolbar-filters.tsx (GalleryFilterTabs, GalleryDesktopFilterGroup)
//   gallery-toolbar-actions.tsx (ActionButton, ViewModeToggle, MoreMenu, AlbumInput)
// ------------------------------------------------------------

const ALL_ALBUMS_TAB = "__all_albums__";

// Gallery status badge
const STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  draft: { label: "Bản nháp", className: "bg-bg-hover text-text-muted" },
  shared: { label: "Đã chia sẻ", className: "bg-success/10 text-success" },
  locked: { label: "Đã khoá", className: "bg-warning/10 text-warning" },
  delivered: { label: "Đã bàn giao", className: "bg-info/10 text-info" },
};

function GalleryStatusBadge({ status, accessUrl }: { status: string; accessUrl?: string | null }) {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.draft;
  return (
    <div className="flex items-center gap-2">
      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-tiny font-semibold ${config.className}`}>
        <Globe size={11} />
        {config.label}
      </span>
      {status === "shared" && accessUrl && (
        <span className="hidden text-tiny text-text-muted lg:inline truncate max-w-40" title={accessUrl}>
          /{accessUrl}
        </span>
      )}
    </div>
  );
}

interface GalleryToolbarProps {
  desktopTools: (el:HTMLDivElement|null)=>void;
  mobileTools: (el:HTMLDivElement|null)=>void;
  contractId: string;
  galleryTitle: string;
  breadcrumbItems?: Array<{ label: string; href?: string }>;
  galleries: GallerySummary[];
  images: GalleryImage[];
  totalImageCount: number;
  groupedImages: ImageGroup[];
  fileFilter: FileFilter;
  activeFilter: StatsFilter;
  activeGalleryId: string | null;
  galleryStatus: string;
  galleryAccessUrl?: string | null;
  rawCount: number;
  jpgCount: number;
  selectedCount: number;
  starredCount: number;
  totalHearts: number;
  commentCount: number;
  viewMode: "grid" | "list";
  sortBy: SortOption;
  watermarkOn: boolean;
  albums: GalleryAlbum[];
  activeAlbumId: string | null;
  showAlbumInput: boolean;
  newAlbumName: string;
  selectedDownloadFiles: { imageId: string; fileName: string }[];
  allDownloadFiles: { imageId: string; fileName: string }[];
  fetchAllSelectedDownloadFiles?: () => Promise<{ imageId: string; fileName: string }[]>;
  fetchAllDownloadFiles?: () => Promise<{ imageId: string; fileName: string }[]>;
  onSetActiveGalleryId: (id: string) => void;
  onSetFileFilter: (filter: FileFilter) => void;
  onSetActiveFilter: (filter: StatsFilter) => void;
  onSetActiveAlbumId: (id: string | null) => void;
  onSort: (sort: SortOption) => void;
  onViewMode: (mode: "grid" | "list") => void;
  onWatermarkToggle: () => void;
  onOpenShare: () => void;
  onOpenSettings?: () => void;
  onSetShowAlbumInput: (show: boolean) => void;
  onSetNewAlbumName: (name: string) => void;
  onCreateAlbum: () => void;
  onOpenFilterModal?: (tab: "drive" | "local" | "export") => void;
  onOpenListModal?: () => void;
}

export default function GalleryToolbar({desktopTools,mobileTools,
  contractId,
  galleryTitle,
  breadcrumbItems,
  galleries,
  images,
  totalImageCount,
  groupedImages,
  fileFilter,
  activeFilter,
  activeGalleryId,
  galleryStatus,
  galleryAccessUrl,
  rawCount,
  jpgCount,
  selectedCount,
  starredCount,
  totalHearts,
  commentCount,
  viewMode,
  sortBy,
  watermarkOn,
  albums,
  activeAlbumId,
  showAlbumInput,
  newAlbumName,
  selectedDownloadFiles,
  allDownloadFiles,
  fetchAllSelectedDownloadFiles,
  fetchAllDownloadFiles,
  onSetActiveGalleryId,
  onSetFileFilter,
  onSetActiveFilter,
  onSetActiveAlbumId,
  onSort,
  onViewMode,
  onWatermarkToggle,
  onOpenShare,
  onOpenSettings,
  onSetShowAlbumInput,
  onSetNewAlbumName,
  onCreateAlbum,
  onOpenFilterModal,
  onOpenListModal,
}: GalleryToolbarProps) {
  const activeGallery = useMemo(() => galleries.find(g => g.id === activeGalleryId), [galleries, activeGalleryId]);
  const isGocGallery = activeGallery?.folder_type === "goc";
  
  const toolbarRef = useRef<HTMLDivElement>(null);
  const scrollRef = useScrollContainer();

  const proofButton=useRef<HTMLButtonElement>(null);
  const [revision,refresh]=useState(0);
  const [guide,showGuide]=useState(false);
  const [tip,hint]=useState("");
  const hold=useRef(0),held=useRef(false);
  const [summary,setSummary]=useState<{id:string;label:string;urgent:boolean;count:number;setup:boolean}>();
  useEffect(()=>{
    if(!activeGalleryId)return;
    let live=true;
    let sequence=0;
    const update=()=>{const request=++sequence;return galleryHandoffState(activeGalleryId).then(r=>{
      if(live&&request===sequence)setSummary(r.success?{id:activeGalleryId,...r.data}:undefined);
    }).catch(()=>{if(live&&request===sequence)setSummary(undefined)})};
    void update();
    window.addEventListener("focus",update);
    return ()=>{live=false;window.removeEventListener("focus",update)};
  },[activeGalleryId,revision,selectedCount]);
  const state=summary?.id===activeGalleryId?summary:undefined;
  const openProof=()=>proofButton.current?.click();
  const proofAction=state?{label:state.label,open:openProof}:undefined;
  useEffect(()=>{if(!tip)return;const id=setTimeout(()=>hint(""),1900);return()=>clearTimeout(id)},[tip]);
  useEffect(()=>{
    toolbarRef.current?.querySelectorAll<HTMLElement>('[data-gallery-tabs] [aria-pressed=true]').forEach(el=>{
      if(!el.offsetWidth)return;
      let box=el.parentElement;
      while(box&&box!==toolbarRef.current){
        if(box.scrollWidth>box.clientWidth&&getComputedStyle(box).overflowX==="auto"){
          box.scrollLeft+=el.getBoundingClientRect().left-box.getBoundingClientRect().left-(box.clientWidth-el.offsetWidth)/2;
          break;
        }
        box=box.parentElement;
      }
    })
  },[activeGalleryId,activeAlbumId,fileFilter]);
  // Apply proportional scrolling pattern to GalleryToolbar
  const { isVisible } = useScrollDirection({
    threshold: 80,
    containerRef: scrollRef,
    headerRef: toolbarRef,
  });

  const statsItems = useMemo<StatItem[]>(() => ([
    {
      icon: Camera,
      label: "ảnh",
      value: String(totalImageCount || images.length),
      tone: "primary",
      onClick: () => onSetActiveFilter("all"),
    },
    {
      icon: Star,
      label: "đề xuất",
      value: String(starredCount),
      tone: "warning",
      active: activeFilter === "starred",
      onClick: () => onSetActiveFilter(activeFilter === "starred" ? "all" : "starred"),
    },
    {
      icon: CircleCheck,
      label: "khách chọn",
      value: String(selectedCount),
      tone: "success",
      active: activeFilter === "selected",
      onClick: () => onSetActiveFilter(activeFilter === "selected" ? "all" : "selected"),
    },
    {
      icon: Heart,
      label: "thả tim",
      value: String(totalHearts),
      tone: "error",
      active: activeFilter === "hearted",
      onClick: () => onSetActiveFilter(activeFilter === "hearted" ? "all" : "hearted"),
    },
    {
      icon: MessageCircle,
      label: "bình luận",
      value: String(commentCount),
      tone: "info",
      active: activeFilter === "commented",
      onClick: () => onSetActiveFilter(activeFilter === "commented" ? "all" : "commented"),
    },
  ]), [activeFilter, commentCount, onSetActiveFilter, selectedCount, starredCount, totalHearts, totalImageCount, images.length]);

  const galleryTabs = useMemo(
    () => galleries.map((gallery) => ({
      label: FOLDER_LABELS[gallery.folder_type || ""] || gallery.title || "Album",
      value: gallery.id,
      count: gallery.imageCount || 0,
    })),
    [galleries]
  );

  const fileTabs = useMemo(
    () => [
      { label: "Tất cả", value: "all", count: groupedImages.length },
      { label: "JPG", value: "jpg", count: jpgCount },
      { label: "RAW", value: "raw", count: rawCount },
    ],
    [groupedImages.length, jpgCount, rawCount]
  );

  const albumTabs = useMemo(
    () => [
      { label: "Tất cả", value: ALL_ALBUMS_TAB },
      ...albums.map((album) => ({
        label: album.title,
        value: album.id,
        count: album.image_count || 0,
      })),
    ],
    [albums]
  );

  const hasDesktopFilters = galleries.length > 1 || rawCount > 0 || albums.length > 0;
  return (<>
    {activeGalleryId&&<ProofPanel key={activeGalleryId} gallery={activeGalleryId} trigger={proofButton} label={state?.label} onChanged={()=>refresh(v=>v+1)}/>}
    {state?.urgent&&isVisible&&createPortal(<div data-gallery-cta="" className="fixed bottom-0 inset-x-0 z-30 flex items-center justify-between border-t border-border bg-bg-card px-4 pt-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] lg:hidden">
      <span className="flex items-center gap-2 text-sm"><CircleCheck size={16} className="text-success"/>{state.count} ảnh</span>
      <Button onClick={openProof}>{state.label}</Button></div>,document.body)}
    {guide&&<CompactDialog title="Hướng dẫn" close={()=>showGuide(false)}>
      <h2 className="section-heading">Bộ lọc ảnh</h2>
      {statsItems.map(({icon:Icon,label,value})=><p key={label} className="my-3 flex items-center gap-3 text-sm capitalize"><Icon size={17}/>{label} · {value}</p>)}
      <p className="mb-4 text-sm">Nhấn giữ bộ lọc để xem tên. Dấu tích xanh là ảnh khách chọn. Dấu tích kép bật chế độ chọn nhiều ảnh.</p>
      <Button className="w-full" onClick={()=>showGuide(false)}>Đã hiểu</Button>
    </CompactDialog>}
    <div data-admin-v9=""
      ref={toolbarRef}
      className={cn(
        "sticky top-0 z-40 border-b border-border/60 bg-bg-base/95 backdrop-blur-md max-lg:pt-[env(safe-area-inset-top)]",
        "lg:transition-transform lg:duration-300 lg:ease-in-out",
        !isVisible && "lg:-translate-y-full"
      )}
      style={{
        transform: 'translateY(var(--header-translate-y, 0px))',
        transition: 'var(--header-transition, transform 0.3s ease)',
        boxShadow: `var(--gallery-toolbar-shadow)`,
      }}
    >
      <div className="space-y-1 px-3 py-1.5 md:px-6 md:py-2">
        <div className="flex items-center justify-between gap-1 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <Link 
              href={`/contracts/${contractId}`} 
              className="lg:hidden p-1.5 -ml-1.5 rounded-full bg-bg-hover text-text-muted hover:text-text-primary"
            >
              <ArrowLeft size={20} />
            </Link>
            <div className="min-w-0 hidden lg:block">
              {breadcrumbItems && (
                <Breadcrumb items={breadcrumbItems} className="text-caption md:text-body-sm" />
              )}
            </div>
            <div className="min-w-0 lg:hidden flex-1">
              <span className="text-body-sm font-semibold truncate block pr-2">{galleryTitle}</span>
            </div>
          </div>
          <div className="flex items-center gap-0 lg:gap-2 shrink-0">
            <div className="flex items-center lg:hidden">
              <div ref={mobileTools}/>
              <GallerySortDropdown value={sortBy} onChange={onSort} />
            </div>
            <div className="hidden min-[420px]:block"><GalleryStatusBadge status={galleryStatus} accessUrl={galleryAccessUrl} /></div>
            <div className="lg:hidden">
              <GalleryMoreMenu layout={{list:viewMode==="list",toggle:()=>onViewMode(viewMode==="list"?"grid":"list")}} proofAction={proofAction} onGuide={()=>showGuide(true)}
                downloadFiles={selectedCount > 0 ? selectedDownloadFiles : allDownloadFiles}
                fetchDownloadFiles={selectedCount > 0 ? fetchAllSelectedDownloadFiles : fetchAllDownloadFiles}
                downloadLabel={selectedCount > 0 ? `Tải ${selectedCount} đã chọn` : "Tải tất cả"}
                onOpenShare={onOpenShare}
                onOpenSettings={onOpenSettings}
                onOpenFilterDrive={onOpenFilterModal ? () => onOpenFilterModal("drive") : undefined}
                onOpenFilterLocal={onOpenFilterModal ? () => onOpenFilterModal("local") : undefined}
                onOpenList={onOpenListModal}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-bg-card px-1 py-0.5 shadow-xs">
          <div className="mood-gallery-stats flex min-w-0 flex-1 items-center justify-between lg:justify-start lg:gap-2 overflow-x-auto scrollbar-hide">
            {statsItems.map(({icon:Icon,label,value,active,onClick},i)=>(
              <Button unstyled type="button" key={label} title={label+" · "+value} aria-label={label+" · "+value}
                aria-pressed={i===0?activeFilter==="all":!!active} onPointerDown={()=>{held.current=false;hold.current=window.setTimeout(()=>{held.current=true;hint(label+" · "+value)},480)}}
                onPointerLeave={()=>clearTimeout(hold.current)} onPointerCancel={()=>clearTimeout(hold.current)} onPointerUp={()=>clearTimeout(hold.current)}
                onClick={()=>{if(held.current){held.current=false;return}
                  try{if(window.innerWidth<768&&!localStorage.getItem("mood.gallery.v9.guide")){
                    hint(label+" · "+value);localStorage.setItem("mood.gallery.v9.guide","1")
                  }}catch{}
                  onClick?.()}}
                className="flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg text-xs tabular-nums text-text-secondary aria-pressed:bg-bg-sidebar aria-pressed:text-primary">
                <Icon className={["text-primary","text-warning","text-success","text-error","text-info"][i]} size={16} strokeWidth={1.7}/><span className="capitalize">{label}</span>{Number(value)>=1000?new Intl.NumberFormat("vi-VN",{maximumFractionDigits:1}).format(Number(value)/1000)+"K":value}
              </Button>
            ))}
          </div>
          <div className="hidden lg:flex lg:items-center lg:justify-between lg:gap-3">

            <div className="shrink-0 flex items-center justify-end gap-1 overflow-visible lg:flex">
              {state&&!state.setup&&<Button size="sm" variant="ghost" onClick={openProof}><ClipboardCheck size={16}/>{state.label}</Button>}
              <div ref={desktopTools}/>
              <GallerySortDropdown value={sortBy} onChange={onSort} />
              <ViewModeToggle viewMode={viewMode} onChange={onViewMode} />
              <ActionButton onClick={onWatermarkToggle} title={watermarkOn ? "Tắt watermark" : "Bật watermark"}>
                {watermarkOn ? <EyeOff size={15} /> : <Eye size={15} />}
                <span>WM</span>
              </ActionButton>
              <GalleryMoreMenu proofAction={proofAction} onGuide={()=>showGuide(true)}
                downloadFiles={selectedCount > 0 ? selectedDownloadFiles : allDownloadFiles}
                fetchDownloadFiles={selectedCount > 0 ? fetchAllSelectedDownloadFiles : fetchAllDownloadFiles}
                downloadLabel={selectedCount > 0 ? `Tải ${selectedCount} đã chọn` : "Tải tất cả"}
                onOpenShare={onOpenShare}
                onOpenSettings={onOpenSettings}
                onOpenFilterDrive={onOpenFilterModal ? () => onOpenFilterModal("drive") : undefined}
                onOpenFilterLocal={onOpenFilterModal ? () => onOpenFilterModal("local") : undefined}
                onOpenList={onOpenListModal}
              />
            </div>
          </div>
        </div>

        <div data-gallery-tabs="" className="space-y-1 lg:hidden">
          {galleries.length > 1 && (
            <GalleryFilterTabs
              tabs={galleryTabs}
              activeTab={activeGalleryId || galleryTabs[0]?.value || ""}
              onChange={(value) => {
                onSetActiveGalleryId(value);
                onSetFileFilter("all");
              }}
            />
          )}

          {rawCount > 0 && (
            <GalleryFilterTabs
              tabs={fileTabs}
              activeTab={fileFilter}
              onChange={(value) => onSetFileFilter(value as FileFilter)}
            />
          )}

          {albums.length > 0 && (
            <GalleryFilterTabs
              tabs={albumTabs}
              activeTab={activeAlbumId || ALL_ALBUMS_TAB}
              onChange={(value) => onSetActiveAlbumId(value === ALL_ALBUMS_TAB ? null : value)}
              trailing={(
                <AlbumCreateInput
                  show={showAlbumInput}
                  name={newAlbumName}
                  onSetShow={onSetShowAlbumInput}
                  onSetName={onSetNewAlbumName}
                  onCreate={onCreateAlbum}
                />
              )}
            />
          )}

        </div>

        {hasDesktopFilters && (
          <div data-gallery-tabs="" className="hidden lg:flex lg:items-center lg:gap-3 lg:overflow-x-auto lg:scrollbar-hide">
            {galleries.length > 1 && (
              <>
                <GalleryDesktopFilterGroup
                  tabs={galleryTabs}
                  activeTab={activeGalleryId || galleryTabs[0]?.value || ""}
                  onChange={(value) => {
                    onSetActiveGalleryId(value);
                    onSetFileFilter("all");
                  }}
                />
                {(rawCount > 0 || albums.length > 0) && <DesktopFilterDivider />}
              </>
            )}

            {rawCount > 0 && (
              <>
                <GalleryDesktopFilterGroup
                  tabs={fileTabs}
                  activeTab={fileFilter}
                  onChange={(value) => onSetFileFilter(value as FileFilter)}
                />
                {albums.length > 0 && <DesktopFilterDivider />}
              </>
            )}

            {albums.length > 0 ? (
              <div className="flex min-w-0 items-center gap-2">
                <GalleryDesktopFilterGroup
                  tabs={albumTabs}
                  activeTab={activeAlbumId || ALL_ALBUMS_TAB}
                  onChange={(value) => onSetActiveAlbumId(value === ALL_ALBUMS_TAB ? null : value)}
                />
                <AlbumCreateInput
                  show={showAlbumInput}
                  name={newAlbumName}
                  onSetShow={onSetShowAlbumInput}
                  onSetName={onSetNewAlbumName}
                  onCreate={onCreateAlbum}
                />
              </div>
            ) : null}
          </div>
        )}
      </div>
      {tip&&<span role="status" className="absolute left-1/2 top-full -translate-x-1/2 rounded-lg bg-text-main px-3 py-2 text-xs text-bg-card">{tip}</span>}
    </div></>
  );
}
