import { Download } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { safeImageUrl } from "@/lib/safeImageUrl";

/** A produced image at full size; open while there is one. */
const ImageLightbox = ({ image, onClose }: { image: string | null; onClose: () => void }) => (
  <Dialog open={!!image} onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="max-w-3xl p-2">
      {image && (
        <div className="bg-checkerboard rounded-md flex items-center justify-center p-4 max-h-[80vh] overflow-auto">
          <img
            src={safeImageUrl(image)}
            alt="Produced output, full size"
            className="rounded shadow-sm"
            style={{ width: "min(640px, 85vw)", height: "auto", imageRendering: "pixelated" }}
          />
        </div>
      )}
      <a
        href={safeImageUrl(image)}
        download="output.png"
        className="absolute left-4 top-4 inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-md bg-background/90 border border-border hover:bg-muted transition-colors"
      >
        <Download size={13} />
        Download
      </a>
    </DialogContent>
  </Dialog>
);

export default ImageLightbox;
