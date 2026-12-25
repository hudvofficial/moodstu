"use client";

import { useState, useCallback, useEffect, useMemo } from "react";
import { Loader2 } from "lucide-react";
import { updateGallerySettings } from "@/app/actions/gallery-admin-actions";
import { reorderImages } from "@/app/actions/gallery-selection-actions";
import type { GallerySettingsPayload } from "@/app/actions/gallery-core";
import { toast } from "sonner";
import {AdminWorkspace} from "./admin-workspace"; // Using CSS Grid version (works better)
import GalleryImageList from "./gallery-image-list";
import GalleryLightbox from "./gallery-lightbox";

import GalleryToolbar from "./gallery-toolbar";
import GalleryFilterModal from "./gallery-filter-modal";
import { GalleryListModal } from "./gallery-list-modal";
import { GallerySettingsModal } from "./gallery-settings-modal";
import { useModal } from "@/lib/context/modal-context";
import { useGalleryData } from "./use-gallery-data";
import {useScrollContainer} from "@/contexts/scroll-container";
import { useSetHeaderSlots } from "@/contexts/header-slots-context";
import { FOLDER_LABELS } from "./gallery-helpers";
import { useNetworkQuality } from "@/hooks/use-network-quality";
import type { GallerySummary, GalleryFilterFile } from "@/types/gallery";
import type { GalleryDataV2Result } from "@/app/actions/gallery-composite-actions";

// ------------------------------------------------------------
// GalleryFullPage - Grid view of all images in a gallery
// Responsive: 3 cols desktop, 2 cols mobile
// ------------------------------------------------------------

interface GalleryFullPageProps {
  contractId: string;
  galleryId: string | null;
  folderType: string | null;
  initialGalleries?: GallerySummary[];
  initialGalleryData?: GalleryDataV2Result;
}

export default function GalleryFullPage({
  contractId,
  galleryId,
  folderType,
  initialGalleries,
  initialGalleryData,
}: GalleryFullPageProps) {
  const {
    galleries, loading, activeGalleryId, fileFilter, sortBy, reactionCounts, commentCount,
    commentCountsPerImage, commentsPerImage, activeFilter, albums, activeAlbumId, viewMode, newAlbumName, showAlbumInput, watermarkOn,
    activeGallery, images, groupedImages, filteredGroups, displayImages,
    rawCount, jpgCount, selectedCount, starredCount, hasPassword, totalHearts,
    allDownloadFiles, selectedDownloadFiles, totalImageCount,
    hasMoreImages, loadingMore, loadMoreImages,
    fetchAllSelectedDownloadFiles, fetchAllHeartedDownloadFiles, fetchAllDownloadFiles,
    setActiveGalleryId, setFileFilter, setActiveFilter, setActiveAlbumId,
    setNewAlbumName, setShowAlbumInput,
    handleSort, handleViewMode, handleWatermarkToggle, handleCreateAlbum, handleToggleStar,
    patchGalleryShareDetails,
  } = useGalleryData(contractId, galleryId, folderType, {
    galleries: initialGalleries,
    galleryData: initialGalleryData,
    galleryDataFor: galleryId,
  });

    // Set header slots for gallery
  const setHeaderSlots = useSetHeaderSlots();
  const galleryTitle = activeGallery
    ? (FOLDER_LABELS[activeGallery.folder_type || ""] || activeGallery.title || "Gallery")
    : "Gallery";

  useEffect(() => {
    setHeaderSlots({
      hideSearch: true,
      hideHeader: true, // Completely hide global header on gallery page
    });
    return () => setHeaderSlots({});
  }, [setHeaderSlots, contractId]);

  const scrollHost=useScrollContainer();
  useEffect(()=>{
    const host=scrollHost.current;
    if(!host||!activeGalleryId)return;
    const key="mood.gallery.scroll."+activeGalleryId;
    const remember=()=>{try{sessionStorage.setItem(key,String(host.scrollTop))}catch{}};
    window.addEventListener("pagehide",remember);
    let frame=0,tries=0;
    const stop=()=>cancelAnimationFrame(frame);
    try{
      const y=Number(sessionStorage.getItem(key));
      if(y>0){
        const restore=()=>{
          if(host.scrollHeight-host.clientHeight>=y||++tries>90){host.scrollTop=y;return}
          frame=requestAnimationFrame(restore);
        };
        frame=requestAnimationFrame(restore);
      }
    }catch{}
    host.addEventListener("wheel",stop);
    host.addEventListener("touchstart",stop);
    return ()=>{stop();window.removeEventListener("pagehide",remember);host.removeEventListener("wheel",stop);host.removeEventListener("touchstart",stop)};
  },[activeGalleryId,scrollHost]);
  const [desktopTools,setDesktopTools]=useState<HTMLDivElement|null>(null);
  const [mobileTools,setMobileTools]=useState<HTMLDivElement|null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [isListModalOpen, setIsListModalOpen] = useState(false);
  const [filterTab, setFilterTab] = useState<"drive" | "local" | "export">("local");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const { openModal } = useModal();
  const [heartedFiles, setHeartedFiles] = useState<GalleryFilterFile[]>([]);
  const [clientSelectedFiles, setClientSelectedFiles] = useState<GalleryFilterFile[]>([]);

  // Share modal handler
  const handleOpenShare = () => {
    if (!activeGallery?.id) return; // Only require galleryId, modal will generate access_url if missing
    openModal("SHARE_GALLERY", {
      accessUrl: activeGallery.access_url,
      customSlug: activeGallery.custom_slug,
      galleryId: activeGallery.id,
      galleryTitle: activeGallery.title || "Album",
      hasPassword,
      shareLinks: activeGallery.shareLinks,
      status: activeGallery.status,
      onSharePrepared: patchGalleryShareDetails,
    });
  };

  // Drive copy is now handled entirely inside GalleryFilterModal to support chunking

  const handleOpenFilterModal = async (tab?: "drive" | "local" | "export") => {
    if (tab) setFilterTab(tab);
    setIsFilterModalOpen(true);
    
    // Nạp thẳng từ DB để không dính giới hạn pagination. Nạp CẢ HAI nguồn vì
    // modal cho đổi qua lại giữa "khách chọn" / "thả tim" / "cả hai" — lọc đuôi
    // JPG để trong modal (một chỗ duy nhất).
    try {
      const [hearted, selected] = await Promise.all([
        fetchAllHeartedDownloadFiles(),
        fetchAllSelectedDownloadFiles(),
      ]);
      setHeartedFiles(hearted);
      setClientSelectedFiles(selected);
    } catch (e) {
      console.error("Lỗi lấy danh sách ảnh để lọc", e);
      toast.error("Không lấy được danh sách ảnh để lọc. Đóng modal và thử lại.");
    }
  };

  // Reorder handler for drag & drop
  const handleReorder = useCallback((fromIdx: number, toIdx: number) => {
    const newGroups = [...filteredGroups];
    const [moved] = newGroups.splice(fromIdx, 1);
    newGroups.splice(toIdx, 0, moved);
    const orderedIds = newGroups.map((g) => g.displayImage.id);
    void reorderImages(orderedIds);
  }, [filteredGroups]);
  const reorderEnabled = viewMode === "list"
    && sortBy === "manual"
    && fileFilter === "all"
    && activeFilter === "all"
    && activeAlbumId === null;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 size={32} className="text-primary animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-base">
      {/* Sticky header block */}
      <GalleryToolbar desktopTools={setDesktopTools} mobileTools={setMobileTools}
        contractId={contractId}
        galleryTitle={galleryTitle}
        breadcrumbItems={[
          { label: "Hợp đồng", href: "/contracts" },
          { label: "Chi tiết", href: `/contracts/${contractId}` },
          { label: galleryTitle },
        ]}
        galleries={galleries}
        images={images}
        groupedImages={groupedImages}
        fileFilter={fileFilter}
        activeFilter={activeFilter}
        activeGalleryId={activeGalleryId}
        galleryStatus={activeGallery?.status || "draft"}
        galleryAccessUrl={activeGallery?.access_url}
        rawCount={rawCount}
        jpgCount={jpgCount}
        selectedCount={selectedCount}
        starredCount={starredCount}
        totalImageCount={totalImageCount}
        totalHearts={totalHearts}
        commentCount={commentCount}
        viewMode={viewMode}
        sortBy={sortBy}
        watermarkOn={watermarkOn}
        albums={albums}
        activeAlbumId={activeAlbumId}
        showAlbumInput={showAlbumInput}
        newAlbumName={newAlbumName}
        selectedDownloadFiles={selectedDownloadFiles}
        allDownloadFiles={allDownloadFiles}
        fetchAllSelectedDownloadFiles={fetchAllSelectedDownloadFiles}
        fetchAllDownloadFiles={fetchAllDownloadFiles}
        onSetActiveGalleryId={(id) => {
          if(activeGalleryId!==id){
            try{sessionStorage.setItem("mood.gallery.scroll."+activeGalleryId,String(scrollHost.current?.scrollTop||0))}catch{}
            scrollHost.current?.scrollTo(0,0);
            const url=new URL(location.href);
            url.searchParams.set("galleryId",id);
            window.history.replaceState(null,"",url);
          }
          setActiveGalleryId(id);setFileFilter("all");
        }}
        onSetFileFilter={setFileFilter}
        onSetActiveFilter={setActiveFilter}
        onSetActiveAlbumId={setActiveAlbumId}
        onSort={handleSort}
        onViewMode={handleViewMode}
        onWatermarkToggle={handleWatermarkToggle}
        onOpenShare={handleOpenShare}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onSetShowAlbumInput={setShowAlbumInput}
        onSetNewAlbumName={setNewAlbumName}
        onCreateAlbum={handleCreateAlbum}
        onOpenFilterModal={handleOpenFilterModal}
        onOpenListModal={() => setIsListModalOpen(true)}
      />

      <GalleryFilterModal
        isOpen={isFilterModalOpen}
        onClose={() => setIsFilterModalOpen(false)}
        heartedFiles={heartedFiles}
        clientSelectedFiles={clientSelectedFiles}
        contractId={contractId}
        galleryId={activeGalleryId}
        defaultTab={filterTab}
      />

      <GalleryListModal
        isOpen={isListModalOpen}
        onClose={() => setIsListModalOpen(false)}
        images={images}
        contractCode={contractId}
        reactionCounts={reactionCounts}
        commentCountsPerImage={commentCountsPerImage}
      />

      {/* Settings modal */}
      {activeGallery && (
        <GallerySettingsModal
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          gallery={activeGallery}
          onSave={async (settings) => {
            const result = await updateGallerySettings(activeGallery.id, settings as GallerySettingsPayload);
            if (!result.success) {
              throw new Error(result.error || "Lỗi cập nhật cài đặt");
            }
            toast.success("Đã lưu cài đặt album");
          }}
        />
      )}


      {/* Image grid or list */}
      {viewMode === "list" ? (
        <GalleryImageList
          groups={filteredGroups}
          onImageClick={(idx: number) => setLightboxIdx(idx)}
          reactionCounts={reactionCounts}
          onToggleStar={handleToggleStar}
          watermarkEnabled={watermarkOn}
          draggable={reorderEnabled}
          onReorder={reorderEnabled ? handleReorder : undefined}
        />
      ) : (
        <AdminWorkspace desktopTools={desktopTools} mobileTools={mobileTools} key={JSON.stringify([activeGalleryId,activeAlbumId,activeFilter,fileFilter,sortBy])}
          groups={filteredGroups}
          onImageClick={(idx: number) => setLightboxIdx(idx)}
          reactionCounts={reactionCounts}
          commentsPerImage={commentsPerImage}
          showClientNote
          onToggleStar={handleToggleStar}
          watermarkEnabled={watermarkOn}
          onLoadMore={loadMoreImages}
          loadingMore={loadingMore}
          hasMore={hasMoreImages}
        />
      )}

      {/* Lightbox */}
      {lightboxIdx !== null && displayImages[lightboxIdx] && (
        <GalleryLightbox
          images={displayImages}
          initialIdx={lightboxIdx}
          onClose={() => setLightboxIdx(null)}
          galleryId={activeGallery?.id}
          coverImageId={activeGallery?.cover_image_id}
          commentsPerImage={commentsPerImage}
        />
      )}
    </div>
  );
}
