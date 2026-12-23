import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "./VideoUploader.css";

const ACCEPTED_TYPES = ["video/mp4", "video/quicktime"];
const ACCEPTED_EXTENSIONS = /\.(mp4|m4v|mov)$/i;

// How long a clip is, read by the browser; null when it can't play the file here (some phones record
// HEVC that desktop Chrome can't decode), in which case the server checks the length.
function readDuration(url) {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => resolve(Number.isFinite(video.duration) ? video.duration : null);
    video.onerror = () => resolve(null);
    video.src = url;
  });
}

// One short video for the listing (a feeding, the animal handled). `value` is { url } for the saved
// clip, { file, previewUrl } for a new one, or null. The limits mirror the server's (post/videos.py);
// the file is uploaded once the listing is saved.
export default function VideoUploader({ value, maxSeconds = 30, maxMb = 20, onChange }) {
  const { t } = useTranslation();
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const previewRef = useRef(null);

  // Revoke the local preview when it's replaced or the editor closes.
  useEffect(() => {
    const preview = value?.previewUrl || null;
    if (previewRef.current && previewRef.current !== preview) URL.revokeObjectURL(previewRef.current);
    previewRef.current = preview;
  }, [value]);
  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  const choose = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    if (!ACCEPTED_TYPES.includes(file.type) && !ACCEPTED_EXTENSIONS.test(file.name)) {
      setError(t("listingVideo.wrongType"));
      return;
    }
    if (file.size > maxMb * 1024 * 1024) {
      setError(t("listingVideo.tooBig", { size: maxMb }));
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    setChecking(true);
    const seconds = await readDuration(previewUrl);
    setChecking(false);
    if (seconds != null && seconds > maxSeconds + 0.5) {
      URL.revokeObjectURL(previewUrl);
      setError(t("listingVideo.tooLong", { seconds: maxSeconds }));
      return;
    }
    onChange({ file, previewUrl });
  };

  const source = value?.previewUrl || value?.url || "";

  return (
    <section className="listing-form-section video-uploader" aria-labelledby="listing-video-heading">
      <h2 id="listing-video-heading" className="listing-form-section-title">{t("listingVideo.heading")}</h2>
      <p className="listing-form-hint">{t("listingVideo.hint", { seconds: maxSeconds, size: maxMb })}</p>
      <p className="listing-form-hint video-uploader-privacy">{t("listingVideo.privacy")}</p>
      {source ? (
        <div className="video-uploader-preview">
          <video src={source} controls muted playsInline preload="metadata" aria-label={t("listingVideo.previewLabel")} />
          <div className="video-uploader-actions">
            <label className="video-uploader-button">
              {t("listingVideo.replace")}
              <input type="file" accept="video/mp4,video/quicktime,.mp4,.mov,.m4v" onChange={choose} className="video-uploader-input" />
            </label>
            <button type="button" className="video-uploader-remove" onClick={() => { setError(""); onChange(null); }}>
              {t("listingVideo.remove")}
            </button>
          </div>
        </div>
      ) : (
        <label className="video-uploader-button">
          {checking ? t("listingVideo.checking") : t("listingVideo.add")}
          <input type="file" accept="video/mp4,video/quicktime,.mp4,.mov,.m4v" onChange={choose} className="video-uploader-input" disabled={checking} />
        </label>
      )}
      {error && <p role="alert" className="video-uploader-error">{error}</p>}
    </section>
  );
}
