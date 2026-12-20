import { useState } from "react";
import { Artwork } from "./Artwork";
import { CoverGlow } from "./CoverGlow";
import { Icon } from "./Icon";
import { RoomPicker } from "./RoomPicker";
import { Sheet } from "./Sheet";
import { Slider } from "./Slider";
import { formatTime } from "../lib/format";
import { useProgressFill } from "../lib/useProgressFill";
import { useTicker } from "../lib/useTicker";
import {
  activeSourceLabel,
  itemImage,
  itemSeed,
  itemSubtitle,
  itemTitle,
  leaderOf,
  playbackState,
  positionFor,
  queueFor,
  volumeLevelOf,
} from "../lib/players";
import { useApp } from "../store";
import { PlayerSettingsContent } from "../screens/PlayerSettingsContent";

/**
 * The dashboard card's own layout. It shows the room that is playing, what is playing and the
 * play/pause control at every size, and adds the rest (artwork, progress, previous/next, volume,
 * room picker and settings) as the card gets bigger. Container queries in styles.css read the
 * card's own width and height, so the same layout works in a small square tile and a wide panel.
 */
export function CardView() {
  const app = useApp();
  const player = leaderOf(app.players, app.selectedId);
  const queue = queueFor(app.players, app.queues, app.selectedId);
  const current = queue?.current_item;
  const playing = queue?.state ? queue.state === "playing" : playbackState(player) === "playing";
  const duration = current?.duration ?? 0;
  const hasProgress = Boolean(current) && duration > 0;

  const [roomsOpen, setRoomsOpen] = useState(false);
  const [settingsFor, setSettingsFor] = useState<string | null>(null);
  const [seekPreview, setSeekPreview] = useState<number | null>(null);

  useTicker(playing);

  const elapsed = seekPreview ?? positionFor(player, queue, duration);
  const level = volumeLevelOf(player);
  const muted = Boolean(player?.volume_muted);
  const track = itemTitle(current) || activeSourceLabel(player, app.providers) || "Nothing playing";
  const subtitle = itemSubtitle(current) || (current ? "" : app.selectedId ? "Ready to play" : "");
  const progress = duration > 0 ? Math.min(100, (elapsed / duration) * 100) : 0;
  const fillRef = useProgressFill(
    hasProgress && playing,
    () => (duration > 0 ? (positionFor(player, queue, duration) / duration) * 100 : 0),
  );

  return (
    <div className="cardview">
      <CoverGlow queue={queue} baseUrl={app.baseUrl} />
      <div className="cardview__inner">
        <div className="cardview__bar">
          <button
            className="cardview__room"
            type="button"
            onClick={() => setRoomsOpen(true)}
            aria-label={`Room: ${player?.name ?? "No room"}. Choose a room`}
          >
            <span className="cardview__roomname">{player?.name ?? "No room"}</span>
            <Icon name="chevronDown" size={14} />
          </button>
          <span className="cardview__spacer" />
          <span className="cardview__brand">SoMaS</span>
          <button
            className="cardview__iconbtn cardview__settings"
            type="button"
            aria-label="Room settings"
            disabled={!player}
            onClick={() => player && setSettingsFor(player.player_id)}
          >
            <Icon name="sliders" size={17} />
          </button>
        </div>

        <div className="cardview__body">
          <div className="cardview__art">
            {current ? (
              <Artwork
                image={itemImage(current)}
                seed={itemSeed(current.media_item) || player?.name}
                baseUrl={app.baseUrl}
                width="100%"
                height="100%"
                radius={12}
                requestSize={512}
                alt={track}
              />
            ) : (
              <span className="cardview__artplaceholder">
                <Icon name="speaker" size={28} />
              </span>
            )}
          </div>

          <div className="cardview__meta">
            <div className="cardview__kicker">{player?.name ?? "No room"}</div>
            <div className="cardview__title">{track}</div>
            {subtitle ? <div className="cardview__sub">{subtitle}</div> : null}
          </div>

          {hasProgress ? (
            <div className="cardview__seek">
              <Slider
                label="Playback position"
                value={Math.min(elapsed, duration || 1)}
                max={duration || 1}
                step={1}
                disabled={!duration || !queue}
                livePercent={() => {
                  if (!duration) return 0;
                  const position = seekPreview ?? positionFor(player, queue, duration);
                  return (Math.min(position, duration) / duration) * 100;
                }}
                onChange={(value) => setSeekPreview(value)}
                onCommit={(value) => {
                  if (queue) void app.seek(queue.queue_id, value);
                  window.setTimeout(() => setSeekPreview(null), 400);
                }}
              />
              <div className="cardview__times">
                <span>{formatTime(elapsed)}</span>
                <span>-{formatTime(Math.max(0, duration - elapsed))}</span>
              </div>
            </div>
          ) : (
            <div className="cardview__seek cardview__seek--empty" aria-hidden="true">
              <div className="cardview__progress">
                <span ref={fillRef} style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}

          <div className="cardview__controls">
            <button
              className="cardview__ctrl cardview__prev"
              type="button"
              aria-label="Previous"
              onClick={() => app.selectedId && void app.previous(app.selectedId)}
            >
              <Icon name="prev" size={26} />
            </button>
            <button
              className="cardview__play"
              type="button"
              aria-label={playing ? "Pause" : "Play"}
              onClick={() => app.selectedId && void app.togglePlay(app.selectedId)}
            >
              <Icon name={playing ? "pause" : "play"} size={24} />
            </button>
            <button
              className="cardview__ctrl cardview__next"
              type="button"
              aria-label="Next"
              onClick={() => app.selectedId && void app.next(app.selectedId)}
            >
              <Icon name="next" size={26} />
            </button>
          </div>

          <div className="cardview__volume">
            <button
              className="cardview__iconbtn"
              type="button"
              aria-label={muted ? "Unmute" : "Mute"}
              onClick={() => player && void app.toggleMute(player.player_id)}
            >
              <Icon name={muted ? "volumeMute" : level > 40 ? "volume" : "volumeLow"} size={18} />
            </button>
            <Slider
              label="Volume"
              value={level}
              onChange={(value) => player && void app.setVolume(player.player_id, value)}
              formatValue={(value) => `${Math.round(value)}%`}
            />
            <span className="cardview__volume-value">{Math.round(level)}</span>
          </div>
        </div>
      </div>

      {roomsOpen ? <RoomPicker onClose={() => setRoomsOpen(false)} /> : null}

      <Sheet
        open={Boolean(settingsFor)}
        onClose={() => setSettingsFor(null)}
        title={settingsFor ? `${app.players[settingsFor]?.name ?? "Room"} settings` : "Room settings"}
        subtitle={settingsFor ? app.players[settingsFor]?.device_info?.model : undefined}
      >
        {settingsFor ? <PlayerSettingsContent playerId={settingsFor} showHero={false} /> : null}
      </Sheet>
    </div>
  );
}
