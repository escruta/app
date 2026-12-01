import { useEffect, useState } from "react";
import { Navigate, Outlet, useNavigate } from "react-router";

import { Modal, Button } from "@/components/ui";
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
        <Modal
          isOpen={isModalOpen}
          onClose={handleSignOut}
          closeOnOutsideClick={false}
          closeOnEscape={false}
          title="Session expired"
          width="sm"
          actions={
            <Button onClick={handleSignOut} variant="primary">
              Sign in again
            </Button>
          }
        >
          <div className="space-y-4">
            <p className="text-gray-700 dark:text-gray-300">
              Your session has expired due to inactivity. Please sign in again to continue using the
              application.
            </p>
          </div>
        </Modal>
      )}
    </>
  );
}
