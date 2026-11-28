param(
	[Parameter(Mandatory = $true)][string]$InputPath,
	[Parameter(Mandatory = $true)][string]$OutputPath
)

$ErrorActionPreference = 'Stop'
$word = $null
$document = $null
try {
	$input = [IO.Path]::GetFullPath($InputPath)
	$output = [IO.Path]::GetFullPath($OutputPath)
	$word = New-Object -ComObject Word.Application
	$word.Visible = $false
	$word.DisplayAlerts = 0
	$word.AutomationSecurity = 3
	$document = $word.Documents.Open($input, $false, $true)
	$document.ExportAsFixedFormat($output, 17)
	$document.Close($false)
	$document = $null
	$word.Quit()
	$word = $null
} finally {
	if ($document -ne $null) {
		$document.Close($false)
		[void][Runtime.InteropServices.Marshal]::ReleaseComObject($document)
	}
	if ($word -ne $null) {
		$word.Quit()
		[void][Runtime.InteropServices.Marshal]::ReleaseComObject($word)
	}
}
