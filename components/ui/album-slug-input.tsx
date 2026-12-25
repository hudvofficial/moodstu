import { Input } from "./input";

export function AlbumSlugInput({value,onChange}:{value:string;onChange:(value:string)=>void}) {
  return (
    <div className="flex min-w-0 w-full items-stretch overflow-hidden rounded-md border border-border focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
      <span className="flex shrink-0 items-center whitespace-nowrap border-r border-border bg-bg-input px-2 text-xs text-text-secondary sm:px-3 sm:text-sm">mood.vn/albums/</span>
      <Input unstyled withBaseStyles={false} type="text" value={value}
        aria-label="Tên miền album" placeholder="ten-album"
        className="min-h-11 w-0 min-w-0 flex-1 border-none bg-transparent px-2 py-2 text-base outline-none focus:ring-0 sm:px-3 sm:text-sm"
        onChange={e=>onChange(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,""))}/>
    </div>
  );
}
