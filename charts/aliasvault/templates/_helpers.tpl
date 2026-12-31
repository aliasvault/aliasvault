{{- define "aliasvault.fullname" -}}
{{- if .Values.fullnameOverride -}}
{{- .Values.fullnameOverride | trunc 50 | trimSuffix "-" -}}
{{- else -}}
{{- $name := default .Chart.Name .Values.nameOverride -}}
{{- if contains $name .Release.Name -}}
{{- .Release.Name | trunc 50 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name $name | trunc 50 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}
{{- end -}}

{{- define "aliasvault.selectorLabels" -}}
app.kubernetes.io/name: {{ default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "aliasvault.labels" -}}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{ include "aliasvault.selectorLabels" . }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end -}}

{{/* "true" on OpenShift, empty otherwise. */}}
{{- define "aliasvault.isOpenShift" -}}
{{- if or (eq .Values.platform "openshift") (and (eq .Values.platform "auto") (.Capabilities.APIVersions.Has "route.openshift.io/v1")) -}}
true
{{- end -}}
{{- end -}}

{{/* Usage: include "aliasvault.image" (dict "root" $ "name" "api") */}}
{{- define "aliasvault.image" -}}
{{- printf "%s/%s:%s" .root.Values.image.registry .name (default .root.Chart.AppVersion .root.Values.image.tag) -}}
{{- end -}}

{{- define "aliasvault.secretName" -}}
{{- default (printf "%s-secrets" (include "aliasvault.fullname" .)) .Values.secrets.existingSecret -}}
{{- end -}}

{{/* The images have no USER, so Kubernetes needs a UID. OpenShift assigns its own from the namespace range. */}}
{{- define "aliasvault.podSecurityContext" -}}
{{- if .root.Values.podSecurityContext -}}
{{- toYaml .root.Values.podSecurityContext }}
{{- else -}}
runAsNonRoot: true
seccompProfile:
  type: RuntimeDefault
{{- if not (include "aliasvault.isOpenShift" .root) }}
runAsUser: {{ .uid }}
runAsGroup: {{ .uid }}
fsGroup: {{ .uid }}
{{- end }}
{{- end }}
{{- end -}}

{{- define "aliasvault.containerSecurityContext" -}}
allowPrivilegeEscalation: false
readOnlyRootFilesystem: true
capabilities:
  drop:
    - ALL
{{- end -}}

{{- define "aliasvault.podSettings" -}}
automountServiceAccountToken: false
enableServiceLinks: false
{{- with .Values.image.pullSecrets }}
imagePullSecrets:
  {{- toYaml . | nindent 2 }}
{{- end }}
{{- with .Values.nodeSelector }}
nodeSelector:
  {{- toYaml . | nindent 2 }}
{{- end }}
{{- with .Values.tolerations }}
tolerations:
  {{- toYaml . | nindent 2 }}
{{- end }}
{{- with .Values.affinity }}
affinity:
  {{- toYaml . | nindent 2 }}
{{- end }}
{{- end -}}

{{- define "aliasvault.databaseEnv" -}}
{{- if .Values.postgresql.enabled -}}
- name: POSTGRES_HOST
  value: {{ include "aliasvault.fullname" . }}-postgres
- name: POSTGRES_PORT
  value: "5432"
- name: POSTGRES_DATABASE
  value: aliasvault
- name: POSTGRES_USER
  value: aliasvault
{{- else -}}
- name: POSTGRES_HOST
  value: {{ required "externalDatabase.host is required when postgresql.enabled is false" .Values.externalDatabase.host | quote }}
- name: POSTGRES_PORT
  value: {{ .Values.externalDatabase.port | quote }}
- name: POSTGRES_DATABASE
  value: {{ .Values.externalDatabase.database | quote }}
- name: POSTGRES_USER
  value: {{ .Values.externalDatabase.user | quote }}
{{- end }}
{{- end -}}

{{/* Usage: include "aliasvault.appVolumes" (dict "root" $ "keys" (list "jwt_key")) */}}
{{- define "aliasvault.appVolumes" -}}
{{- $external := and (not .root.Values.postgresql.enabled) .root.Values.externalDatabase.existingSecret -}}
- name: secrets
  projected:
    defaultMode: 0440
    sources:
      {{- if $external }}
      - secret:
          name: {{ $external }}
          items:
            - key: {{ .root.Values.externalDatabase.existingSecretPasswordKey }}
              path: postgres_password
      {{- else }}
      - secret:
          name: {{ include "aliasvault.secretName" .root }}
          items:
            - key: postgres_password
              path: postgres_password
      {{- end }}
      {{- range .keys }}
      - secret:
          name: {{ include "aliasvault.secretName" $.root }}
          items:
            - key: {{ . }}
              path: {{ . }}
      {{- end }}
      {{- range .optionalKeys }}
      - secret:
          name: {{ include "aliasvault.secretName" $.root }}
          optional: true
          items:
            - key: {{ . }}
              path: {{ . }}
      {{- end }}
- name: logs
  emptyDir: {}
- name: tmp
  emptyDir: {}
{{- end -}}

{{- define "aliasvault.appVolumeMounts" -}}
- name: secrets
  mountPath: /secrets
  readOnly: true
- name: logs
  mountPath: /logs
- name: tmp
  mountPath: /tmp
{{- end -}}
