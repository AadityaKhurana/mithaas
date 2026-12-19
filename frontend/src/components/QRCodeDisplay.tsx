export default function QRCodeDisplay({ qrCode }: { qrCode: string }) {
  if (!qrCode) return null;

  return (
    <img className="room-qr" src={qrCode} alt="QR code to join Mithaas room" width={200} height={200} />
  );
}
