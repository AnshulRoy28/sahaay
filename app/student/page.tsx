import type { Metadata } from "next";
import { StudentApp } from "@/components/student";

export const metadata: Metadata = { title: "Sahaay · Student Classroom" };
export default function StudentPage() { return <StudentApp />; }
