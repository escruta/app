import { useEffect, useState } from "react";
import { Navigate, Outlet, useNavigate } from "react-router";

import { ConfirmDialog } from "@/components/ui";
import { useAuth } from "@/hooks";

export function ProtectedRoute() {
  const navigate = useNavigate();
  const { isAuthenticated, checkTokenValidity, signOut } = useAuth();
  const [isModalOpen, setIsModalOpen] = useState(false);

  const handleSignOut = () => {
    setIsModalOpen(false);
    signOut();
    navigate("/welcome", { replace: true });
  };

  useEffect(() => {
    let intervalId: NodeJS.Timeout;

    const checkSession = () => {
      if (isAuthenticated() && !checkTokenValidity()) {
        setIsModalOpen(true);
      }
    };

    if (isAuthenticated()) {
      checkSession();
      intervalId = setInterval(checkSession, 3000);
    }

    return () => {
      if (intervalId) {
        clearInterval(intervalId);
      }
    };
  }, [isAuthenticated, checkTokenValidity]);

  if (!isAuthenticated()) {
    return <Navigate to="/welcome" />;
  }

  return (
    <>
      <Outlet />
      {isModalOpen && (
        <ConfirmDialog
          isOpen={isModalOpen}
          onClose={handleSignOut}
          onConfirm={handleSignOut}
          closeOnOutsideClick={false}
          closeOnEscape={false}
          hideCancel
          title="Session expired"
          description="Your session has expired due to inactivity. Please sign in again to continue using the application."
          confirmLabel="Sign in again"
        />
      )}
    </>
  );
}
