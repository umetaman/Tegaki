import { useEffect } from "react";

export function Snackbar({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2500);
    return () => clearTimeout(t);
  }, [message, onDone]);
  return (
    <div className="snackbar" role="status">
      {message}
    </div>
  );
}
