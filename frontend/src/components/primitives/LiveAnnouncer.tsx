import React, { createContext, useCallback, useContext, useState } from "react";

interface AnnouncerContextValue {
  announce: (message: string) => void;
}

const AnnouncerContext = createContext<AnnouncerContextValue>({
  announce: () => {},
});

export function LiveAnnouncerProvider({ children }: { children: React.ReactNode }) {
  const [announcement, setAnnouncement] = useState("");

  const announce = useCallback((message: string) => {
    setAnnouncement("");
    window.setTimeout(() => {
      setAnnouncement(message);
    }, 30);
  }, []);

  return (
    <AnnouncerContext.Provider value={{ announce }}>
      {children}
      <div role="status" aria-live="polite" aria-atomic="true" className="visually-hidden">
        {announcement}
      </div>
    </AnnouncerContext.Provider>
  );
}

export function useAnnouncer(): (message: string) => void {
  return useContext(AnnouncerContext).announce;
}
