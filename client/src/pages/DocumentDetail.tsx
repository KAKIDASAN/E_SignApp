// This page has been superseded by the new validation platform.
// Redirect to the ValidationList page.
import { useEffect } from "react";
import { useLocation } from "wouter";

export default function DocumentDetail() {
  const [, navigate] = useLocation();
  useEffect(() => {
    navigate("/validations", { replace: true });
  }, [navigate]);
  return null;
}
