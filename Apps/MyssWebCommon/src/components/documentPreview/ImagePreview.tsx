import styles from "./DocumentPreview.module.css";

interface ImagePreviewProps {
  url: string;
  fileName: string;
  /** Percent of the preview's width. */
  zoom: number;
  onError: () => void;
}

// The scroll region takes focus so a keyboard can pan a zoomed image.
export default function ImagePreview({
  url,
  fileName,
  zoom,
  onError,
}: Readonly<ImagePreviewProps>) {
  return (
    <div
      className={styles.viewport}
      role="region"
      aria-label={fileName}
      tabIndex={0}
    >
      <img
        className={styles.image}
        src={url}
        alt={`Uploaded image: ${fileName}`}
        style={{ width: `${zoom}%` }}
        onError={onError}
      />
    </div>
  );
}
