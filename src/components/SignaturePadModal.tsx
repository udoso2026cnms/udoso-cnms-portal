import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool, Save, X } from 'lucide-react';
import { processInkAssetToTransparentPng } from '../lib/imageUtils';

interface SignaturePadModalProps {
  leaderName: string;
  leaderTitle: string;
  onClose: () => void;
  onSave: (transparentPngDataUrl: string) => Promise<void>;
}

export const SignaturePadModal: React.FC<SignaturePadModalProps> = ({
  leaderName,
  leaderTitle,
  onClose,
  onSave,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const [inkColor, setInkColor] = useState<'#0F2B6B' | '#0F172A'>('#0F2B6B');
  const [lineWidth, setLineWidth] = useState<number>(3.2);
  const [hasStrokes, setHasStrokes] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 2;
    const cssWidth = 520;
    const cssHeight = 200;
    canvas.width = cssWidth * dpr;
    canvas.height = cssHeight * dpr;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(dpr, dpr);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    }
  }, []);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = 520 / rect.width;
    const scaleY = 200 / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCoords(e);
    drawingRef.current = true;
    lastPointRef.current = pt;

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (ctx) {
      ctx.fillStyle = inkColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      setHasStrokes(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPointRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;

    const pt = getCoords(e);
    const prev = lastPointRef.current;
    const midX = (prev.x + pt.x) / 2;
    const midY = (prev.y + pt.y) / 2;

    ctx.strokeStyle = inkColor;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPointRef.current = pt;
    setHasStrokes(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    setHasStrokes(false);
  };

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokes) return;
    setSaving(true);
    try {
      const rawPng = canvas.toDataURL('image/png');
      const trimmedPng = await processInkAssetToTransparentPng(rawPng, {
        maxDim: 540,
        maxBytes: 155_000,
        inkStyle: 'original',
        isStamp: false,
      });
      await onSave(trimmedPng);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <PenTool className="w-4 h-4 text-blue-900" />
              Saini Moja kwa Moja (Transparent Ink)
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {leaderName} · {leaderTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-600">Rangi ya Wino:</span>
              <button
                type="button"
                onClick={() => setInkColor('#0F2B6B')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${
                  inkColor === '#0F2B6B'
                    ? 'border-blue-900 bg-blue-50 text-blue-950'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                Bluu Rasmi
              </button>
              <button
                type="button"
                onClick={() => setInkColor('#0F172A')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${
                  inkColor === '#0F172A'
                    ? 'border-slate-900 bg-slate-100 text-slate-950'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                Mweusi Rasmi
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-600">Unene:</span>
              <select
                value={lineWidth}
                onChange={(e) => setLineWidth(Number(e.target.value))}
                className="px-2 py-1 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value={2.2}>Nyembamba</option>
                <option value={3.2}>Wastani</option>
                <option value={4.6}>Nene</option>
              </select>
            </div>
          </div>

          <div className="relative border-2 border-dashed border-slate-300 rounded-xl bg-white overflow-hidden">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-full h-48 touch-none cursor-crosshair block"
            />
            <div className="pointer-events-none absolute inset-x-10 bottom-7 border-b border-slate-300" />
            {!hasStrokes && (
              <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                Chora sahihi yako hapa kwa kutumia kipanya au kidole...
              </p>
            )}
          </div>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <Eraser className="w-3.5 h-3.5" />
              Futa Upya
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Ghairi
              </button>
              <button
                type="button"
                disabled={!hasStrokes || saving}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Inahifadhi...' : 'Hifadhi Sahihi'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
