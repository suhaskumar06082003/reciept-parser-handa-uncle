import { useState, useRef, DragEvent, ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import styles from './UploadPage.module.css';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png'];

export default function UploadPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function acceptFile(f: File) {
    if (!ACCEPTED_TYPES.includes(f.type)) {
      setError('Only JPG and PNG files are accepted.');
      return;
    }
    setError(null);
    setFile(f);
    setPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(f);
    });
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped) acceptFile(dropped);
  }

  function handleInputChange(e: ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files?.[0];
    if (selected) acceptFile(selected);
    // Reset so the same file can be re-selected
    e.target.value = '';
  }

  async function handleSubmit() {
    if (!file || isLoading) return;
    setIsLoading(true);
    setError(null);
    try {
      const body = new FormData();
      body.append('image', file);
      const { data } = await axios.post<{ id: number }>('/api/receipts', body);
      navigate(`/receipts/${data.id}`);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        if (!err.response) {
          setError('Upload failed. Check your connection.');
        } else if (err.response.status === 422) {
          setError("Couldn't read this receipt. Try a clearer photo.");
        } else {
          const msg =
            (err.response.data as { error?: string })?.error ??
            `Server error ${err.response.status}`;
          setError(msg);
        }
      } else {
        setError('Upload failed. Check your connection.');
      }
      setIsLoading(false);
    }
  }

  const zoneClass = [
    styles.dropZone,
    isDragging ? styles.dragging : '',
    preview ? styles.hasFile : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Receipt Parser</h1>
        <p className={styles.subtitle}>
          Drop a receipt image to extract merchant, items, and totals using AI.
        </p>
      </header>

      <div
        className={zoneClass}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => !isLoading && fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
        aria-label="Upload receipt image"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png"
          className={styles.hiddenInput}
          onChange={handleInputChange}
        />

        {preview ? (
          <img src={preview} alt="Receipt preview" className={styles.preview} />
        ) : (
          <div className={styles.hint}>
            <UploadIcon />
            <p className={styles.hintPrimary}>Drag &amp; drop a receipt here</p>
            <p className={styles.hintSecondary}>or click to select &mdash; JPG or PNG, max 10 MB</p>
          </div>
        )}
      </div>

      {preview && !isLoading && (
        <button
          className={styles.changeBtn}
          onClick={(e) => {
            e.stopPropagation();
            fileInputRef.current?.click();
          }}
        >
          Change image
        </button>
      )}

      {error && (
        <div className={styles.errorBox} role="alert">
          <ErrorIcon />
          <span>{error}</span>
        </div>
      )}

      <button
        className={styles.submitBtn}
        onClick={handleSubmit}
        disabled={!file || isLoading}
      >
        {isLoading ? (
          <>
            <span className={styles.spinner} aria-hidden="true" />
            Analyzing receipt…
          </>
        ) : (
          'Parse Receipt'
        )}
      </button>
    </div>
  );
}

function UploadIcon() {
  return (
    <svg
      className={styles.uploadIcon}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

function ErrorIcon() {
  return (
    <svg
      className={styles.errorIcon}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  );
}
