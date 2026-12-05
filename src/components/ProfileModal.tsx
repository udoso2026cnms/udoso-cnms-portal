import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  LogOut,
  Mail,
  RefreshCw,
  RotateCw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../lib/firebase';
import { readFileAsDataUrl } from '../lib/imageUtils';

interface ProfileModalProps {
  onClose: () => void;
}

const PREVIEW_SIZE = 260;
const CROP_RADIUS_RATIO = 0.46; // diameter = 92% of preview box
const EXPORT_SIZE = 360;
const MAX_PHOTO_DATA_URL_LEN = 140_000;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'UD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const ProfileModal: React.FC<ProfileModalProps> = ({ onClose }) => {
  const {
    firebaseUser,
    userAccount,
    offices,
    leaderSignatures,
    isAdmin,
    logout,
  } = useAuth();

  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Interactive cropper state
  const [cropImage, setCropImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(
    null,
  );

  const userOffice = useMemo(
    () => offices.find((o) => o.id === userAccount?.officeId),
    [offices, userAccount?.officeId],
  );

  const currentAsset = userAccount ? leaderSignatures[userAccount.leaderId] : undefined;
  const savedPhotoUrl = currentAsset?.photoDataUrl || '';
  const savedSignatureUrl = currentAsset?.signatureDataUrl || '';

  const computeBaseScale = useCallback(
    (img: HTMLImageElement, rotDeg: number): number => {
      const normalizedRot = ((rotDeg % 360) + 360) % 360;
      const swapped = normalizedRot === 90 || normalizedRot === 270;
      const w = swapped ? img.naturalHeight : img.naturalWidth;
      const h = swapped ? img.naturalWidth : img.naturalHeight;
      const cropDiameter = PREVIEW_SIZE * (CROP_RADIUS_RATIO * 2);
      return Math.max(cropDiameter / Math.max(1, w), cropDiameter / Math.max(1, h));
    },
    [],
  );

  const clampPan = useCallback(
    (nextPan: { x: number; y: number }, img: HTMLImageElement, nextZoom: number, rotDeg: number) => {
      const normalizedRot = ((rotDeg % 360) + 360) % 360;
      const swapped = normalizedRot === 90 || normalizedRot === 270;
      const w = (swapped ? img.naturalHeight : img.naturalWidth) * computeBaseScale(img, rotDeg) * nextZoom;
      const h = (swapped ? img.naturalWidth : img.naturalHeight) * computeBaseScale(img, rotDeg) * nextZoom;
      const cropRadius = PREVIEW_SIZE * CROP_RADIUS_RATIO;
      const maxPanX = Math.max(40, w / 2 - cropRadius * 0.35);
      const maxPanY = Math.max(40, h / 2 - cropRadius * 0.35);
      return {
        x: Math.max(-maxPanX, Math.min(maxPanX, nextPan.x)),
        y: Math.max(-maxPanY, Math.min(maxPanY, nextPan.y)),
      };
    },
    [computeBaseScale],
  );

  const renderPreviewCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !cropImage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const baseScale = computeBaseScale(cropImage, rotation);
    const totalScale = baseScale * zoom;

    ctx.clearRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);

    ctx.save();
    ctx.translate(PREVIEW_SIZE / 2 + pan.x, PREVIEW_SIZE / 2 + pan.y);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(totalScale, totalScale);
    ctx.drawImage(
      cropImage,
      -cropImage.naturalWidth / 2,
      -cropImage.naturalHeight / 2,
    );
    ctx.restore();

    // Circular crop guide overlay
    const radius = PREVIEW_SIZE * CROP_RADIUS_RATIO;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
    ctx.beginPath();
    ctx.rect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);
    ctx.arc(PREVIEW_SIZE / 2, PREVIEW_SIZE / 2, radius, 0, Math.PI * 2, true);
    ctx.fill('evenodd');

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(PREVIEW_SIZE / 2, PREVIEW_SIZE / 2, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }, [cropImage, zoom, rotation, pan, computeBaseScale]);

  useEffect(() => {
    renderPreviewCanvas();
  }, [renderPreviewCanvas]);

  const handleSelectFile = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setFeedback(null);
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Tafadhali chagua faili la picha (JPG, PNG, au WebP).');
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      const img = new Image();
      img.onload = () => {
        setCropImage(img);
        setZoom(1);
        setRotation(0);
        setPan({ x: 0, y: 0 });
      };
      img.onerror = () => {
        setErrorMsg('Imeshindwa kufungua picha uliyochagua.');
      };
      img.src = dataUrl;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kusoma picha.');
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!cropImage) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDragging || !dragStartRef.current || !cropImage) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;
    setPan(
      clampPan(
        { x: dragStartRef.current.panX + dx, y: dragStartRef.current.panY + dy },
        cropImage,
        zoom,
        rotation,
      ),
    );
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleSaveCroppedPhoto = async () => {
    if (!cropImage || !firebaseUser || !userAccount) return;
    setSaving(true);
    setErrorMsg(null);
    setFeedback(null);

    try {
      const outCanvas = document.createElement('canvas');
      outCanvas.width = EXPORT_SIZE;
      outCanvas.height = EXPORT_SIZE;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) {
        throw new Error('Kivinjari kimeshindwa kuchakata picha.');
      }

      const cropDiameter = PREVIEW_SIZE * (CROP_RADIUS_RATIO * 2);
      const exportFactor = EXPORT_SIZE / cropDiameter;
      const baseScale = computeBaseScale(cropImage, rotation);
      const totalScale = baseScale * zoom * exportFactor;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, EXPORT_SIZE, EXPORT_SIZE);

      ctx.save();
      ctx.translate(
        EXPORT_SIZE / 2 + pan.x * exportFactor,
        EXPORT_SIZE / 2 + pan.y * exportFactor,
      );
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(totalScale, totalScale);
      ctx.drawImage(
        cropImage,
        -cropImage.naturalWidth / 2,
        -cropImage.naturalHeight / 2,
      );
      ctx.restore();

      let photoDataUrl = outCanvas.toDataURL('image/jpeg', 0.9);
      for (const quality of [0.84, 0.76, 0.68, 0.58, 0.48]) {
        if (photoDataUrl.length <= MAX_PHOTO_DATA_URL_LEN) break;
        photoDataUrl = outCanvas.toDataURL('image/jpeg', quality);
      }

      await setDoc(
        doc(db, 'leaderAssets', userAccount.leaderId),
        {
          leaderId: userAccount.leaderId,
          photoDataUrl,
          updatedByUid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      setCropImage(null);
      setFeedback('Picha yako ya profaili imekatwa vizuri na kuhifadhiwa!');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Imeshindwa kuhifadhi picha ya profaili.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!firebaseUser || !userAccount) return;
    setRemoving(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await setDoc(
        doc(db, 'leaderAssets', userAccount.leaderId),
        {
          leaderId: userAccount.leaderId,
          photoDataUrl: '',
          updatedByUid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      setFeedback('Picha ya profaili imeondolewa.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Imeshindwa kuondoa picha ya profaili.',
      );
    } finally {
      setRemoving(false);
    }
  };

  if (!userAccount) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Profaili Yangu &amp; Picha ya Akaunti
            </h2>
            <p className="text-xs text-slate-500">
              Pakia na ukate picha yako ya profaili itakayoonekana kwenye akaunti na orodha ya uongozi.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg"
            aria-label="Funga profaili"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {feedback && (
            <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {errorMsg && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
              {errorMsg}
            </div>
          )}

          {cropImage ? (
            /* Interactive Circular Photo Cropper */
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    Kata Picha (Buruta na Kuza)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Shikilia picha na uiburuze kuiweka katikati ya duara nyeupe.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCropImage(null)}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Ghairi
                </button>
              </div>

              <div className="flex justify-center">
                <canvas
                  ref={canvasRef}
                  width={PREVIEW_SIZE}
                  height={PREVIEW_SIZE}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className={`rounded-xl border border-slate-300 shadow-inner touch-none select-none ${
                    isDragging ? 'cursor-grabbing' : 'cursor-grab'
                  }`}
                  style={{ width: PREVIEW_SIZE, height: PREVIEW_SIZE }}
                />
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const next = Math.max(1, Number((zoom - 0.15).toFixed(2)));
                      setZoom(next);
                      setPan((p) => clampPan(p, cropImage, next, rotation));
                    }}
                    className="p-1.5 border border-slate-300 bg-white rounded-lg text-slate-700 hover:bg-slate-100"
                    title="Punguza ukubwa"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.05}
                    value={zoom}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setZoom(next);
                      setPan((p) => clampPan(p, cropImage, next, rotation));
                    }}
                    className="flex-1 accent-blue-700"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = Math.min(3, Number((zoom + 0.15).toFixed(2)));
                      setZoom(next);
                      setPan((p) => clampPan(p, cropImage, next, rotation));
                    }}
                    className="p-1.5 border border-slate-300 bg-white rounded-lg text-slate-700 hover:bg-slate-100"
                    title="Kuza picha"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] font-mono-tabular text-slate-600 w-10 text-right">
                    {zoom.toFixed(1)}x
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const nextRot = (rotation + 90) % 360;
                        setRotation(nextRot);
                        setPan({ x: 0, y: 0 });
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      Zungusha 90°
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setZoom(1);
                        setRotation(0);
                        setPan({ x: 0, y: 0 });
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Weka Kati
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveCroppedPhoto()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Inahifadhi...' : 'Kata & Hifadhi Picha'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Profile Overview + Upload Trigger */
            <>
              <div className="flex flex-col sm:flex-row sm:items-center gap-5 bg-slate-50 border border-slate-200 rounded-xl p-5">
                <div className="relative shrink-0 self-center sm:self-auto">
                  {savedPhotoUrl ? (
                    <img
                      src={savedPhotoUrl}
                      alt={userAccount.fullName}
                      className="w-24 h-24 rounded-full object-cover border-2 border-white shadow-md bg-white"
                    />
                  ) : (
                    <div className="w-24 h-24 rounded-full bg-blue-900 text-white font-display font-bold text-2xl flex items-center justify-center border-2 border-white shadow-md">
                      {getInitials(userAccount.fullName)}
                    </div>
                  )}
                  <label
                    className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-blue-900 hover:bg-blue-950 text-white flex items-center justify-center border-2 border-white shadow cursor-pointer"
                    title="Pakia picha mpya"
                  >
                    <Camera className="w-4 h-4" />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleSelectFile(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                <div className="flex-1 min-w-0 text-center sm:text-left space-y-1.5">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 truncate">
                      {userAccount.fullName}
                    </h3>
                    <p className="text-xs font-semibold text-blue-900">
                      {userAccount.title}
                    </p>
                  </div>
                  <p className="text-xs text-slate-600">
                    {userOffice?.name || userAccount.officeId}
                  </p>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 bg-white border border-slate-200 px-2.5 py-1 rounded-md">
                      <Mail className="w-3 h-3 text-slate-400" />
                      {userAccount.emailLower}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 px-2.5 py-1 rounded-md">
                      <ShieldCheck className="w-3 h-3 text-blue-800" />
                      {isAdmin ? 'Katibu Mkuu Mtendaji (Admin)' : 'Kiongozi wa CNMS'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Photo Actions */}
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg cursor-pointer">
                  <Upload className="w-4 h-4" />
                  {savedPhotoUrl ? 'Pakia & Kata Picha Mpya' : 'Pakia Picha ya Profaili'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      void handleSelectFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>

                {savedPhotoUrl && (
                  <button
                    type="button"
                    disabled={removing}
                    onClick={() => void handleRemovePhoto()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {removing ? 'Inaondoa...' : 'Ondoa Picha'}
                  </button>
                )}
              </div>

              {/* Official Signature Status Preview */}
              <div className="border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    Hali ya Sahihi Yako Rasmi
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {savedSignatureUrl
                      ? 'Sahihi yako tayari imepakiwa na inaweza kutumika kwenye Studio ya Matangazo.'
                      : 'Sahihi yako bado haijapakiwa kwenye Hifadhi ya Admin / Studio.'}
                  </p>
                </div>
                {savedSignatureUrl ? (
                  <div className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg shrink-0">
                    <img
                      src={savedSignatureUrl}
                      alt="Sahihi"
                      className="h-9 max-w-[110px] object-contain"
                    />
                  </div>
                ) : (
                  <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md shrink-0">
                    Haijapakiwa
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              void logout();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg"
          >
            <LogOut className="w-3.5 h-3.5" />
            Toka Kwenye Mfumo
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
          >
            Funga
          </button>
        </div>
      </div>
    </div>
  );
};
