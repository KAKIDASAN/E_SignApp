// This page has been superseded by the new validation platform.
// Redirect to the UploadValidate page.
import { useEffect } from "react";
import { useLocation } from "wouter";

export default function DocumentUpload() {
  const [, navigate] = useLocation();
  useEffect(() => {
    navigate("/upload", { replace: true });
  }, [navigate]);
  return null;
}
