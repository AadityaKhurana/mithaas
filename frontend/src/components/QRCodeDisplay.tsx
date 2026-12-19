
type QRCodeDisplayProps = {
    qrCode: string;
  };
  
  function QRCodeDisplay({ qrCode }: QRCodeDisplayProps) {
    if (!qrCode) return null;
  
    return (
      <div>
        <p>Scan this QR code to join the conversation.</p>
        <img
          src={qrCode}
          alt="QR code to join Mithaas room"
          width={200}
          height={200}
        />
      </div>
    );
  }
  
  export default QRCodeDisplay;
  