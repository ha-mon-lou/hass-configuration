#!/usr/bin/env bash
############################################################
# HOME ASSISTANT - INVENTARIO DE INTEGRACIONES EXTERNAS
#
# show    Mostrar instalación actual
# check   Comparar con inventario registrado
# update  Actualizar inventario explícitamente
############################################################

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
INVENTORY="$ROOT/custom_components_inventory.json"

cd "$ROOT"

generate_inventory() {
  local manifests

  shopt -s nullglob
  manifests=(custom_components/*/manifest.json)

  if [ "${#manifests[@]}" -eq 0 ]; then
    echo "ERROR: no se encontraron manifiestos" >&2
    return 1
  fi

  jq -es '
    if all(.[];
      (.domain | type == "string" and length > 0) and
      (.version | type == "string" and length > 0)
    ) then
      map({
        domain,
        name,
        version,
        documentation,
        issue_tracker,
        codeowners: (.codeowners // []),
        requirements: (.requirements // []),
        dependencies: (.dependencies // []),
        integration_type,
        iot_class
      })
      | sort_by(.domain)
    else
      error("Manifiesto sin dominio o versión válida")
    end
  ' "${manifests[@]}"
}

case "${1:-show}" in

  show)
    generate_inventory
    ;;

  check)
    if [ ! -f "$INVENTORY" ]; then
      echo "ERROR: inventario todavía inexistente"
      exit 2
    fi

    TEMP=$(mktemp)
    trap 'rm -f "$TEMP"' EXIT

    generate_inventory > "$TEMP"

    if diff -u "$INVENTORY" "$TEMP"; then
      echo "✅ Inventario sincronizado"
    else
      echo "⚠️ Inventario diferente o error de comparación"
      exit 1
    fi
    ;;

  update)
    TEMP=$(mktemp "$ROOT/.inventory.XXXXXX")
    trap 'rm -f "$TEMP"' EXIT

    generate_inventory > "$TEMP"

    chmod 644 "$TEMP"
    mv "$TEMP" "$INVENTORY"

    echo "✅ Inventario actualizado"
    echo "Integraciones: $(jq length "$INVENTORY")"
    ;;

  *)
    echo "Uso: $0 {show|check|update}"
    exit 2
    ;;

esac
