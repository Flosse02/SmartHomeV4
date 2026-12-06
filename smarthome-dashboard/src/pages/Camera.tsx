'use client';

import { useSmartHome } from '@/hooks/useSmartHome';
import { useEffect, useState, useRef } from 'react';
import { AddIcon, CloseIcon, MinusIcon } from '@/lib/icons';

// Snapshots through this server (/api/ha/camera/<id>), refreshed every couple of
// seconds: HA's live stream URL needs the token, which must stay off the browser.
const SNAPSHOT_MS = 2000;

export default function Camera() {
    const { cameras } = useSmartHome();
    const [expanded, setExpanded] = useState<string | null>(null);
    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const draggingRef = useRef(false);
    const lastPosRef = useRef({ x: 0, y: 0 });
    const containerRef = useRef<HTMLDivElement>(null);

    const handleExpand = (id: string) => {
        setExpanded(id);
        setZoom(1);
        setPan({ x: 0, y: 0 });
    };

    const onMouseDown = (e: React.MouseEvent) => {
        if (zoom <= 1) return;
        draggingRef.current = true;
        lastPosRef.current = { x: e.clientX, y: e.clientY };
    };

    const onMouseMove = (e: React.MouseEvent) => {
        if (!draggingRef.current) return;
        const dx = e.clientX - lastPosRef.current.x;
        const dy = e.clientY - lastPosRef.current.y;
        lastPosRef.current = { x: e.clientX, y: e.clientY };

        setPan(p => {
            const container = containerRef.current;
            if (!container) return p;
            const { width, height } = container.getBoundingClientRect();
            const maxX = (width * (zoom - 1)) / 2;
            const maxY = (height * (zoom - 1)) / 2;
            return {
                x: Math.max(-maxX, Math.min(maxX, p.x + dx)),
                y: Math.max(-maxY, Math.min(maxY, p.y + dy)),
            };
        });
    };

    const onMouseUp = () => { draggingRef.current = false; };

    return (
        <div className="camera-page">
            <h1>Cameras</h1>
            {cameras.length === 0 ? (
                <p>No cameras available.</p>
            ) : null}
            
            {expanded && (
                <div className="camera-expanded">
                    <div className="camera-expanded-inner" onClick={e => e.stopPropagation()}>
                        <button className="camera-expanded-close" onClick={() => setExpanded(null)}>
                            <CloseIcon />
                        </button>
                        <div className="camera-expanded-zoom-btns">
                            <button onClick={() => setZoom(z => Math.min(z + 0.25, 3))}><AddIcon /></button>
                            <span>{Math.round(zoom * 100)}%</span>
                            <button onClick={() => setZoom(z => {
                                const next = Math.max(z - 0.25, 0.25);
                                if (next === 1) setPan({ x: 0, y: 0 });
                                return next;
                            })}><MinusIcon /></button>
                        </div>
                        <p className="camera-name">
                            {cameras.find(c => c.id === expanded)?.name}
                        </p>
                        <div
                            ref={containerRef}
                            style={{ width: '100%', height: '100%', overflow: 'hidden' }}
                        >
                            <div
                                style={{
                                    transform: `scale(${zoom}) translate(${pan.x / zoom}px, ${pan.y / zoom}px)`,
                                    transformOrigin: 'center center',
                                    transition: draggingRef.current ? 'none' : 'transform 0.2s ease',
                                    width: '100%',
                                    height: '100%',
                                    cursor: zoom > 1 ? 'grab' : 'default',
                                }}
                                onMouseDown={onMouseDown}
                                onMouseMove={onMouseMove}
                                onMouseUp={onMouseUp}
                                onMouseLeave={onMouseUp}
                            >
                                <CameraFeed
                                    entityId={expanded}
                                    name={cameras.find(c => c.id === expanded)?.name ?? ''}
                                    onClick={() => {}}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <div className="camera-grid">
                {cameras.map(camera => (
                    <div className="camera-card" key={camera.id} onClick={() => handleExpand(camera.id)}>
                        <p className="camera-name">{camera.name}</p>
                        <CameraFeed
                            entityId={camera.id}
                            name={camera.name}
                            onClick={() => {}}
                        />
                    </div>
                ))}
            </div>
        </div>
    );
}

function CameraFeed({ entityId, name, onClick }: { entityId: string; name: string; onClick: () => void }) {
    const [tick, setTick] = useState(() => Date.now());
    useEffect(() => {
        const t = setInterval(() => setTick(Date.now()), SNAPSHOT_MS);
        return () => clearInterval(t);
    }, []);

    return (
        <div className="camera-card" onClick={onClick}>
            <div className="camera-feed">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/ha/camera/${encodeURIComponent(entityId)}?t=${tick}`} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
        </div>
    );
}