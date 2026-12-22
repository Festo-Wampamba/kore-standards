"use client"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { UploadCloudIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react"

import { maxResumeBytes } from "../resumeLimits"

type ResumeUploadProps = {
  hasResume: boolean
  returnTo?: string
}

export function ResumeUpload({ hasResume, returnTo }: ResumeUploadProps) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isUploading, setIsUploading] = useState(false)

  function selectFile(nextFile: File | undefined) {
    setError(null)

    if (nextFile == null) return
    setSaved(false)
    if (
      nextFile.type !== "application/pdf" &&
      !nextFile.name.toLowerCase().endsWith(".pdf")
    ) {
      setFile(null)
      setError("Choose a PDF file.")
      if (inputRef.current != null) inputRef.current.value = ""
      return
    }
    if (nextFile.size > maxResumeBytes) {
      setFile(null)
      setError("The résumé must be 8 MiB or smaller.")
      if (inputRef.current != null) inputRef.current.value = ""
      return
    }

    setFile(nextFile)
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    selectFile(event.target.files?.[0])
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setIsDragging(false)
    selectFile(event.dataTransfer.files[0])
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (file == null) {
      setError("Choose a PDF file before uploading.")
      return
    }

    setError(null)
    setIsUploading(true)
    try {
      const response = await fetch("/api/resume", {
        method: "POST",
        headers: { "Content-Type": "application/pdf" },
        body: file,
      })
      const result = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: unknown }
        | null

      if (!response.ok || result?.ok !== true) {
        throw new Error(
          typeof result?.error === "string"
            ? result.error
            : "The résumé could not be uploaded. Try again."
        )
      }

      setFile(null)
      if (inputRef.current != null) inputRef.current.value = ""
      setSaved(true)
      router.refresh()
      if (returnTo != null) router.push(returnTo)
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "The résumé could not be uploaded. Try again."
      )
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <a className="text-sm underline" href="/privacy" target="_blank" rel="noopener noreferrer">How KORE handles your CV and applications</a>
      <div
        onDragEnter={(event) => {
          event.preventDefault()
          setIsDragging(true)
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (event.currentTarget === event.target) setIsDragging(false)
        }}
        onDrop={handleDrop}
        className={cn(
          "rounded-lg border border-dashed p-6 text-center transition-colors",
          isDragging && "border-primary bg-primary/5",
          isUploading && "pointer-events-none opacity-60"
        )}
      >
        <label
          htmlFor="resume-file"
          tabIndex={isUploading ? -1 : 0}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault()
              inputRef.current?.click()
            }
          }}
          className="flex cursor-pointer flex-col items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <UploadCloudIcon className="size-8 text-muted-foreground" aria-hidden="true" />
          <span className="font-medium">
            {hasResume ? "Drop a replacement résumé here or browse" : "Drop your résumé here or browse"}
          </span>
          <span id="resume-file-help" className="text-sm text-muted-foreground">
            PDF files only, up to 8 MiB
          </span>
        </label>
        <input
          ref={inputRef}
          id="resume-file"
          name="resume"
          type="file"
          accept="application/pdf,.pdf"
          onChange={handleInputChange}
          disabled={isUploading}
          aria-describedby={error == null ? "resume-file-help" : "resume-file-help resume-file-error"}
          aria-invalid={error != null}
          className="sr-only"
        />
      </div>

      {file != null && (
        <p className="text-sm" aria-live="polite">
          Selected: <span className="font-medium">{file.name}</span> ({formatBytes(file.size)})
        </p>
      )}

      {saved && <p role="status" className="text-sm">Résumé saved. Previous applications keep their original copy.</p>}

      {error != null && (
        <p id="resume-file-error" className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      <Button type="submit" disabled={file == null || isUploading}>
        {isUploading ? "Uploading…" : hasResume ? "Replace résumé" : "Upload résumé"}
      </Button>
    </form>
  )
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} bytes`
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`
}
