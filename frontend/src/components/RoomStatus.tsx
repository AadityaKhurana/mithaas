export type RoomConnection = "disconnected" | "connecting" | "open" | "reconnecting" | "error";

const labels: Record<RoomConnection, string> = {
  disconnected: "Disconnected",
  connecting: "Connecting",
  open: "Connected",
  reconnecting: "Reconnecting",
  error: "Connection issue",
};

export default function RoomStatus({ status, closed = false }: { status: RoomConnection; closed?: boolean }) {
  return (
    <span className="room-status" data-status={closed ? "closed" : status} role="status">
      <span className="status-dot" aria-hidden="true" />
      {closed ? "Room closed" : labels[status]}
    </span>
  );
}
